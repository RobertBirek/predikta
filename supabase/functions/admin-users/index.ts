import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { z } from "https://deno.land/x/zod@v3.23.8/mod.ts";
import { corsPreflight, jsonResponse as sharedJsonResponse } from "../_shared/cors.ts";
import { createCallerClient, createServiceClient } from "../_shared/supabaseAdmin.ts";
import { getRequestIp } from "../_shared/auth.ts";
import { claimRateLimit, rateLimitResponse, RateLimitError } from "../_shared/rateLimit.ts";
import {
  isPrivilegedTargetMutationBlocked,
  isSelfAdminRoleDowngradeBlocked,
  isStatusTransitionAllowed,
  type EffectiveStatus,
  type ProfileStatus,
} from "./guards.ts";
import { buildUserRoleAssignmentRow } from "./roleAssignments.ts";
import { buildUserGroupAssignmentRow } from "./groupAssignments.ts";

// ===== Zod schemas =====
const APP_ROLES = ["super_admin", "admin", "user"] as const;
const STATUSES = ["active", "inactive", "suspended", "invited", "deleted"] as const;
const BULK_OPS = ["activate", "deactivate", "suspend", "update_role", "assign_groups"] as const;

const userIdSchema = z.string().uuid({ message: "Pole user_id musi byc poprawnym UUID" });
const emailSchema = z.string().trim().email({ message: "Nieprawidlowy adres email" }).max(255);
const passwordSchema = z.string().min(6, { message: "Haslo musi miec co najmniej 6 znakow" }).max(128);
const roleSchema = z.enum(APP_ROLES);
const statusSchema = z.enum(STATUSES);

const actionSchemas = {
  create_user: z.object({
    email: emailSchema,
    password: passwordSchema,
    first_name: z.string().trim().max(100).optional().default(""),
    last_name: z.string().trim().max(100).optional().default(""),
    role: roleSchema.optional(),
  }),
  invite_user: z.object({ email: emailSchema }),
  change_user_status: z.object({ user_id: userIdSchema, status: statusSchema }),
  deactivate_user: z.object({ user_id: userIdSchema }),
  activate_user: z.object({ user_id: userIdSchema }),
  suspend_user: z.object({ user_id: userIdSchema }),
  soft_delete_user: z.object({ user_id: userIdSchema }),
  restore_user: z.object({ user_id: userIdSchema }),
  reset_user_password: z.object({ user_id: userIdSchema, new_password: passwordSchema }),
  update_user_role: z.object({ user_id: userIdSchema, role: roleSchema }),
  assign_groups: z.object({
    user_id: userIdSchema,
    group_ids: z.array(z.string().uuid()).default([]),
  }),
  bulk_user_operation: z.object({
    operation: z.enum(BULK_OPS),
    user_ids: z.array(z.string().uuid()).min(1, { message: "Brak uzytkownikow do aktualizacji" }).max(100, { message: "Maksymalnie 100 użytkowników jednocześnie" }),
    role: roleSchema.optional(),
    group_ids: z.array(z.string().uuid()).optional(),
  }),
  list_users: z.object({}).optional().default({}),
} as const;

const requestSchema = z.object({
  action: z.enum(
    Object.keys(actionSchemas) as [keyof typeof actionSchemas, ...Array<keyof typeof actionSchemas>],
    { errorMap: () => ({ message: "Pole action jest wymagane" }) },
  ),
}).passthrough();

type ActionName = keyof typeof actionSchemas;
type ActionParams<K extends ActionName> = z.infer<(typeof actionSchemas)[K]>;

// ===== Domain types =====
type AuthUser = {
  id: string;
  email?: string | null;
  [k: string]: unknown;
};

type RoleRow = { role: string; user_id?: string };
type ProfileFullRow = { user_id: string; [k: string]: unknown };
type UserGroupRow = { user_id: string; group_id: string; groups?: { name?: string | null } | null };

type ActionResult = Record<string, unknown>;

type ErrorCode =
  | "unauthorized"
  | "forbidden"
  | "validation_error"
  | "resource_not_found"
  | "invalid_state_transition"
  | "critical_safety_rule_blocked"
  | "internal_error";

type ProfileRow = {
  user_id: string;
  account_status: string | null;
  deleted_at: string | null;
};

const allowedTargetStatuses = new Set<EffectiveStatus>([
  "active",
  "inactive",
  "suspended",
  "invited",
  "deleted",
]);

class AppError extends Error {
  code: ErrorCode;
  status: number;

  constructor(code: ErrorCode, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const jsonResponse = sharedJsonResponse;

const normalizeProfileStatus = (status: string | null): ProfileStatus => {
  if (status === "active" || status === "inactive" || status === "suspended" || status === "invited") {
    return status;
  }
  return "inactive";
};

const getEffectiveStatus = (profile: ProfileRow): EffectiveStatus =>
  profile.deleted_at ? "deleted" : normalizeProfileStatus(profile.account_status);

async function enforceAdminUsersMutationRateLimit(adminClient: ReturnType<typeof createServiceClient>, userId: string, action: string) {
  const { allowed, retryAfterSeconds } = await claimRateLimit(adminClient, {
    bucket: `admin.users.${action}`,
    key: `user:${userId}`,
    windowSeconds: 60,
    maxRequests: 30,
  });

  if (!allowed) {
    throw new RateLimitError(retryAfterSeconds, `Zbyt wiele zmian użytkowników. Spróbuj ponownie za ${retryAfterSeconds} s.`);
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return corsPreflight();
  }

  const requestIp = getRequestIp(req);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      throw new AppError("unauthorized", "Unauthorized", 401);
    }

    const callerClient = createCallerClient(authHeader);

    const {
      data: { user: caller },
      error: callerError,
    } = await callerClient.auth.getUser();

    if (callerError || !caller) {
      throw new AppError("unauthorized", "Unauthorized", 401);
    }

    const { data: roles, error: rolesError } = await callerClient
      .from("user_roles")
      .select("role")
      .eq("user_id", caller.id);

    if (rolesError) {
      throw new AppError("internal_error", "Nie udalo sie zweryfikowac roli uzytkownika", 500);
    }

    const isAdmin = roles?.some((r: RoleRow) => r.role === "admin" || r.role === "super_admin");
    if (!isAdmin) {
      throw new AppError("forbidden", "Forbidden", 403);
    }
    const isSuperAdmin = !!roles?.some((r: RoleRow) => r.role === "super_admin");
    const guardSuperAdminAssignment = (targetRole: string | undefined | null) => {
      if (targetRole === "super_admin" && !isSuperAdmin) {
        throw new AppError("forbidden", "Brak uprawnien do przypisania roli super_admin", 403);
      }
    };

    const adminClient = createServiceClient();
    const permissionCache = new Map<string, boolean>();

    const ensurePermission = async (permissionCode: string) => {
      if (permissionCache.get(permissionCode)) {
        return;
      }

      const { data, error } = await adminClient.rpc("has_permission", {
        _user_id: caller.id,
        _permission: permissionCode,
      });

      if (error) {
        throw new AppError("internal_error", "Nie udalo sie zweryfikowac uprawnien", 500);
      }

      if (!data) {
        throw new AppError("forbidden", `Brak wymaganego uprawnienia: ${permissionCode}`, 403);
      }

      permissionCache.set(permissionCode, true);
    };

    // Supabase admin.listUsers() defaults to a single page of 50 users.
    // Paginate so user listing and duplicate-email checks stay correct
    // beyond 50 accounts.
    const fetchAllAuthUsers = async (): Promise<AuthUser[]> => {
      const perPage = 1000;
      let page = 1;
      const all: AuthUser[] = [];

      for (;;) {
        const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage });
        if (error) {
          throw new AppError("internal_error", "Nie udalo sie pobrac listy uzytkownikow", 500);
        }

        const batch = (data?.users as unknown as AuthUser[] | undefined) ?? [];
        all.push(...batch);

        if (batch.length < perPage) {
          break;
        }
        page += 1;
      }

      return all;
    };

    const fetchProfileOrThrow = async (userId: string): Promise<ProfileRow> => {
      if (!userId || typeof userId !== "string") {
        throw new AppError("validation_error", "Pole user_id jest wymagane", 400);
      }

      const { data: profile, error: profileError } = await adminClient
        .from("profiles")
        .select("user_id, account_status, deleted_at")
        .eq("user_id", userId)
        .maybeSingle();

      if (profileError) {
        throw new AppError("internal_error", "Nie udalo sie pobrac profilu uzytkownika", 500);
      }

      if (!profile) {
        throw new AppError("resource_not_found", "Nie znaleziono uzytkownika", 404);
      }

      return profile as ProfileRow;
    };

    const ensureLastSuperAdminSafe = async (targetUserId: string, nextStatus: EffectiveStatus) => {
      if (!["inactive", "suspended", "deleted"].includes(nextStatus)) {
        return;
      }

      const { data: currentRoles, error: currentRolesError } = await adminClient
        .from("user_roles")
        .select("role")
        .eq("user_id", targetUserId);

      if (currentRolesError) {
        throw new AppError("internal_error", "Nie udalo sie zweryfikowac roli docelowego uzytkownika", 500);
      }

      const isSuperAdmin = currentRoles?.some((r: RoleRow) => r.role === "super_admin");
      if (!isSuperAdmin) {
        return;
      }

      const { data: allSuperAdmins, error: allSuperAdminsError } = await adminClient
        .from("user_roles")
        .select("user_id")
        .eq("role", "super_admin");

      if (allSuperAdminsError) {
        throw new AppError("internal_error", "Nie udalo sie zweryfikowac krytycznej reguly super_admin", 500);
      }

      if ((allSuperAdmins?.length || 0) <= 1) {
        throw new AppError(
          "critical_safety_rule_blocked",
          "Nie mozna zmienic statusu ostatniego super_admina",
          409,
        );
      }
    };

    const ensureRoleChangeSuperAdminSafe = async (targetUserId: string, nextRole: string) => {
      const { data: currentRoles, error: currentRolesError } = await adminClient
        .from("user_roles")
        .select("role")
        .eq("user_id", targetUserId);

      if (currentRolesError) {
        throw new AppError("internal_error", "Nie udalo sie pobrac obecnych rol", 500);
      }

      const wasSuperAdmin = currentRoles?.some((r: RoleRow) => r.role === "super_admin");
      const willBeSuperAdmin = nextRole === "super_admin";
      if (!wasSuperAdmin || willBeSuperAdmin) {
        return;
      }

      const { data: allSuperAdmins, error: allSuperAdminsError } = await adminClient
        .from("user_roles")
        .select("user_id")
        .eq("role", "super_admin");

      if (allSuperAdminsError) {
        throw new AppError("internal_error", "Nie udalo sie zweryfikowac krytycznej reguly super_admin", 500);
      }

      if ((allSuperAdmins?.length || 0) <= 1) {
        throw new AppError(
          "critical_safety_rule_blocked",
          "Nie mozna odebrac roli ostatniemu super_adminowi",
          409,
        );
      }
    };

    const targetHasSuperAdminRole = async (targetUserId: string): Promise<boolean> => {
      const { data, error } = await adminClient
        .from("user_roles")
        .select("role")
        .eq("user_id", targetUserId)
        .eq("role", "super_admin")
        .limit(1);

      if (error) {
        throw new AppError("internal_error", "Nie udalo sie zweryfikowac roli docelowego uzytkownika", 500);
      }

      return (data?.length ?? 0) > 0;
    };

    // Block any non-super_admin actor from mutating a super_admin account.
    const ensureActorMayMutateTarget = async (targetUserId: string) => {
      if (
        isPrivilegedTargetMutationBlocked({
          actorIsSuperAdmin: isSuperAdmin,
          targetIsSuperAdmin: await targetHasSuperAdminRole(targetUserId),
        })
      ) {
        throw new AppError("forbidden", "Brak uprawnien do modyfikacji konta super_admina", 403);
      }
    };

    const writeAuditLog = async (
      action: string,
      targetUserId: string,
      details: Record<string, unknown>,
    ) => {
      const { error: auditError } = await adminClient.from("audit_logs").insert({
        user_id: caller.id,
        action,
        entity_type: "user",
        entity_id: targetUserId,
        details,
        ip_address: requestIp,
      });

      if (auditError) {
        throw new AppError("internal_error", "Nie udalo sie zapisac audytu", 500);
      }
    };

    const writeStatusAuditLog = async (
      targetUserId: string,
      fromStatus: EffectiveStatus,
      toStatus: EffectiveStatus,
      sourceAction: string,
    ) => {
      const { error: auditError } = await adminClient.from("audit_logs").insert({
        user_id: caller.id,
        action: "user.status_changed",
        entity_type: "user",
        entity_id: targetUserId,
        details: {
          target_user_id: targetUserId,
          from_status: fromStatus,
          to_status: toStatus,
          source_action: sourceAction,
        },
        ip_address: requestIp,
      });

      if (auditError) {
        throw new AppError("internal_error", "Nie udalo sie zapisac audytu zmiany statusu", 500);
      }
    };

    const changeUserStatus = async (
      userId: string,
      targetStatusRaw: string,
      sourceAction: string,
    ) => {
      await ensurePermission("users.status.update");

      if (!targetStatusRaw || typeof targetStatusRaw !== "string") {
        throw new AppError("validation_error", "Pole status jest wymagane", 400);
      }

      const targetStatus = targetStatusRaw as EffectiveStatus;
      if (!allowedTargetStatuses.has(targetStatus)) {
        throw new AppError("validation_error", "Nieobslugiwany status docelowy", 400);
      }

      await ensureActorMayMutateTarget(userId);

      const profile = await fetchProfileOrThrow(userId);
      const fromStatus = getEffectiveStatus(profile);

      if (fromStatus === targetStatus) {
        throw new AppError(
          "invalid_state_transition",
          `Uzytkownik ma juz status ${targetStatus}`,
          409,
        );
      }

      if (!isStatusTransitionAllowed(fromStatus, targetStatus)) {
        throw new AppError(
          "invalid_state_transition",
          `Nielegalne przejscie statusu z ${fromStatus} do ${targetStatus}`,
          409,
        );
      }

      await ensureLastSuperAdminSafe(userId, targetStatus);

      const updatePayload: Record<string, unknown> = {};
      if (targetStatus === "deleted") {
        updatePayload.deleted_at = new Date().toISOString();
      } else {
        updatePayload.account_status = targetStatus;
        updatePayload.deleted_at = null;
      }

      const { data: updatedProfile, error: updateError } = await adminClient
        .from("profiles")
        .update(updatePayload)
        .eq("user_id", userId)
        .select("user_id, account_status, deleted_at")
        .maybeSingle();

      if (updateError) {
        throw new AppError("internal_error", "Nie udalo sie zaktualizowac statusu uzytkownika", 500);
      }

      if (!updatedProfile) {
        throw new AppError("resource_not_found", "Nie znaleziono uzytkownika", 404);
      }

      const toStatus = getEffectiveStatus(updatedProfile as ProfileRow);
      await writeStatusAuditLog(userId, fromStatus, toStatus, sourceAction);

      return {
        success: true,
        user_id: userId,
        from_status: fromStatus,
        to_status: toStatus,
      };
    };

    const restoreDeletedUser = async (userId: string, sourceAction: string) => {
      await ensurePermission("users.status.update");
      await ensureActorMayMutateTarget(userId);

      const profile = await fetchProfileOrThrow(userId);
      const fromStatus = getEffectiveStatus(profile);

      if (fromStatus !== "deleted") {
        throw new AppError(
          "invalid_state_transition",
          "Mozna przywrocic tylko uzytkownika w statusie deleted",
          409,
        );
      }

      const { data: updatedProfile, error: updateError } = await adminClient
        .from("profiles")
        .update({
          deleted_at: null,
          account_status: "active",
        })
        .eq("user_id", userId)
        .select("user_id, account_status, deleted_at")
        .maybeSingle();

      if (updateError) {
        throw new AppError("internal_error", "Nie udalo sie przywrocic uzytkownika", 500);
      }

      if (!updatedProfile) {
        throw new AppError("resource_not_found", "Nie znaleziono uzytkownika", 404);
      }

      const toStatus = getEffectiveStatus(updatedProfile as ProfileRow);
      await writeStatusAuditLog(userId, fromStatus, toStatus, sourceAction);

      return {
        success: true,
        user_id: userId,
        from_status: fromStatus,
        to_status: toStatus,
      };
    };

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      throw new AppError("validation_error", "Nieprawidlowy payload JSON", 400);
    }

    const envelope = requestSchema.safeParse(rawBody);
    if (!envelope.success) {
      throw new AppError("validation_error", "Pole action jest wymagane", 400);
    }
    const action = envelope.data.action as ActionName;
    const rawParams = (rawBody ?? {}) as Record<string, unknown>;

    if (action !== "list_users") {
      await enforceAdminUsersMutationRateLimit(adminClient, caller.id, action);
    }

    const parseParams = <K extends ActionName>(name: K): ActionParams<K> => {
      const parsed = actionSchemas[name].safeParse(rawParams);
      if (!parsed.success) {
        const message = parsed.error.issues[0]?.message ?? "Nieprawidlowe dane wejsciowe";
        throw new AppError("validation_error", message, 400);
      }
      return parsed.data as ActionParams<K>;
    };

    let result: ActionResult;

    switch (action) {
      case "create_user": {
        await ensurePermission("users.create");
        const { email, password, first_name, last_name, role } = parseParams("create_user");
        const existingUsers = await fetchAllAuthUsers();

        const exists = existingUsers.find((u) => u.email === email);
        if (exists) {
          throw new AppError("validation_error", "Uzytkownik z tym adresem email juz istnieje", 400);
        }

        const { data: newUser, error: createError } = await adminClient.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { first_name, last_name },
        });

        if (createError || !newUser?.user) {
          throw new AppError("validation_error", "Nie udalo sie utworzyc uzytkownika", 400);
        }

        if (role && role !== "user") {
          guardSuperAdminAssignment(role);
          const assignedAt = new Date().toISOString();
          const { error: roleAssignError } = await adminClient.from("user_roles").insert({
            ...buildUserRoleAssignmentRow({
              userId: newUser.user.id,
              role,
              actorUserId: caller.id,
              assignedAt,
            }),
          });

          if (roleAssignError) {
            throw new AppError("internal_error", "Nie udalo sie przypisac roli", 500);
          }
        }

        await writeAuditLog("user.created", newUser.user.id, {
          target_user_id: newUser.user.id,
          email,
          assigned_role: role ?? "user",
          source_action: "create_user",
        });

        result = { user: newUser.user };
        break;
      }

      case "invite_user": {
        await ensurePermission("users.create");
        const { email } = parseParams("invite_user");
        const existingUsers = await fetchAllAuthUsers();

        const exists = existingUsers.find((u) => u.email === email);
        if (exists) {
          throw new AppError("validation_error", "Uzytkownik z tym adresem email juz istnieje", 400);
        }

        const { data: invited, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(email);
        if (inviteError || !invited?.user?.id) {
          throw new AppError("validation_error", "Nie udalo sie wyslac zaproszenia", 400);
        }

        const invitedUserId = invited.user.id;
        const currentProfile = await fetchProfileOrThrow(invitedUserId);
        const fromStatus = getEffectiveStatus(currentProfile);

        const { data: invitedProfile, error: invitedProfileError } = await adminClient
          .from("profiles")
          .update({
            account_status: "invited",
            deleted_at: null,
          })
          .eq("user_id", invitedUserId)
          .select("user_id, account_status, deleted_at")
          .maybeSingle();

        if (invitedProfileError || !invitedProfile) {
          throw new AppError("internal_error", "Nie udalo sie ustawic statusu invited", 500);
        }

        await writeStatusAuditLog(
          invitedUserId,
          fromStatus,
          getEffectiveStatus(invitedProfile as ProfileRow),
          "invite_user",
        );

        await writeAuditLog("user.invited", invitedUserId, {
          target_user_id: invitedUserId,
          email,
          source_action: "invite_user",
        });

        result = { user: invited.user };
        break;
      }

      case "change_user_status": {
        const { user_id, status } = parseParams("change_user_status");
        result = await changeUserStatus(user_id, status, "change_user_status");
        break;
      }

      case "deactivate_user": {
        const { user_id } = parseParams("deactivate_user");
        result = await changeUserStatus(user_id, "inactive", "deactivate_user");
        break;
      }

      case "activate_user": {
        const { user_id } = parseParams("activate_user");
        result = await changeUserStatus(user_id, "active", "activate_user");
        break;
      }

      case "suspend_user": {
        const { user_id } = parseParams("suspend_user");
        result = await changeUserStatus(user_id, "suspended", "suspend_user");
        break;
      }

      case "soft_delete_user": {
        const { user_id } = parseParams("soft_delete_user");
        result = await changeUserStatus(user_id, "deleted", "soft_delete_user");
        break;
      }

      case "restore_user": {
        const { user_id } = parseParams("restore_user");
        result = await restoreDeletedUser(user_id, "restore_user");
        break;
      }

      case "reset_user_password": {
        await ensurePermission("users.edit");
        const { user_id, new_password } = parseParams("reset_user_password");
        await ensureActorMayMutateTarget(user_id);
        const { error: pwError } = await adminClient.auth.admin.updateUserById(user_id, {
          password: new_password,
        });
        if (pwError) {
          throw new AppError("validation_error", "Nie udalo sie zresetowac hasla", 400);
        }
        await writeAuditLog("user.password_reset", user_id, { target_user_id: user_id });
        result = { success: true };
        break;
      }

      case "update_user_role": {
        await ensurePermission("users.roles");
        const { user_id, role } = parseParams("update_user_role");
        guardSuperAdminAssignment(role);
        await ensureActorMayMutateTarget(user_id);
        await ensureRoleChangeSuperAdminSafe(user_id, role);

        if (isSelfAdminRoleDowngradeBlocked({ actorUserId: caller.id, targetUserId: user_id, nextRole: role })) {
          throw new AppError("critical_safety_rule_blocked", "Nie mozesz odebrac sobie dostepu administracyjnego", 409);
        }

        const assignedAt = new Date().toISOString();
        const { data: previousRolesData } = await adminClient
          .from("user_roles")
          .select("role")
          .eq("user_id", user_id);
        const previousRoles = (previousRolesData ?? []).map((r: RoleRow) => r.role);

        const { error: deleteRolesError } = await adminClient.from("user_roles").delete().eq("user_id", user_id);
        if (deleteRolesError) {
          throw new AppError("internal_error", "Nie udalo sie usunac poprzednich rol", 500);
        }

        const { error: roleError } = await adminClient.from("user_roles").insert(
          buildUserRoleAssignmentRow({
            userId: user_id,
            role,
            actorUserId: caller.id,
            assignedAt,
          }),
        );
        if (roleError) {
          throw new AppError("validation_error", "Nie udalo sie zapisac nowej roli", 400);
        }

        await writeAuditLog("user.role_changed", user_id, { previous_roles: previousRoles, new_role: role });

        result = { success: true };
        break;
      }

      case "assign_groups": {
        await ensurePermission("groups.manage");
        const { user_id, group_ids } = parseParams("assign_groups");
        await ensureActorMayMutateTarget(user_id);

        const { error: clearGroupsError } = await adminClient.from("user_groups").delete().eq("user_id", user_id);
        if (clearGroupsError) {
          throw new AppError("internal_error", "Nie udalo sie usunac istniejacych grup", 500);
        }

        if (group_ids.length) {
          const assignedAt = new Date().toISOString();
          const rows = group_ids.map((groupId: string) => buildUserGroupAssignmentRow({
            userId: user_id,
            groupId,
            actorUserId: caller.id,
            assignedAt,
          }));
          const { error: groupError } = await adminClient.from("user_groups").insert(rows);
          if (groupError) {
            throw new AppError("validation_error", "Nie udalo sie przypisac grup", 400);
          }
        }

        await writeAuditLog("user.groups_changed", user_id, { group_ids });

        result = { success: true };
        break;
      }

      case "bulk_user_operation": {
        const { operation, user_ids, role, group_ids } = parseParams("bulk_user_operation");

        if (operation === "activate" || operation === "deactivate" || operation === "suspend") {
          await ensurePermission("users.status.update");
        } else if (operation === "update_role") {
          await ensurePermission("users.roles");
        } else if (operation === "assign_groups") {
          await ensurePermission("groups.manage");
        }

        const successful_ids: string[] = [];
        const failed_ids: string[] = [];

        for (const user_id of user_ids) {
          try {
            if (operation === "activate") {
              await changeUserStatus(user_id, "active", "bulk_user_operation.activate");
            } else if (operation === "deactivate") {
              await changeUserStatus(user_id, "inactive", "bulk_user_operation.deactivate");
            } else if (operation === "suspend") {
              await changeUserStatus(user_id, "suspended", "bulk_user_operation.suspend");
            } else if (operation === "update_role") {
              if (!role) {
                throw new AppError("validation_error", "Brak roli docelowej", 400);
              }
              guardSuperAdminAssignment(role);
              await ensureActorMayMutateTarget(user_id);
              if (isSelfAdminRoleDowngradeBlocked({ actorUserId: caller.id, targetUserId: user_id, nextRole: role })) {
                throw new AppError("critical_safety_rule_blocked", "Nie mozesz odebrac sobie dostepu administracyjnego", 409);
              }
              await ensureRoleChangeSuperAdminSafe(user_id, role);
              const assignedAt = new Date().toISOString();

              const { data: previousRolesData } = await adminClient
                .from("user_roles")
                .select("role")
                .eq("user_id", user_id);
              const previousRoles = (previousRolesData ?? []).map((r: RoleRow) => r.role);

              const { error: removeRolesError } = await adminClient
                .from("user_roles")
                .delete()
                .eq("user_id", user_id);
              if (removeRolesError) {
                throw new AppError("internal_error", "Nie udalo sie usunac starych rol", 500);
              }
              const { error: roleError } = await adminClient.from("user_roles").insert(
                buildUserRoleAssignmentRow({
                  userId: user_id,
                  role,
                  actorUserId: caller.id,
                  assignedAt,
                }),
              );
              if (roleError) {
                throw new AppError("validation_error", "Nie udalo sie zapisac nowej roli", 400);
              }

              await writeAuditLog("user.bulk_role_changed", user_id, { previous_roles: previousRoles, new_role: role });
            } else if (operation === "assign_groups") {
              await ensureActorMayMutateTarget(user_id);
              const { error: clearGroupsError } = await adminClient
                .from("user_groups")
                .delete()
                .eq("user_id", user_id);
              if (clearGroupsError) {
                throw new AppError("internal_error", "Nie udalo sie usunac grup", 500);
              }

              if (group_ids?.length) {
                const assignedAt = new Date().toISOString();
                const rows = group_ids.map((groupId: string) => buildUserGroupAssignmentRow({
                  userId: user_id,
                  groupId,
                  actorUserId: caller.id,
                  assignedAt,
                }));
                const { error: groupError } = await adminClient.from("user_groups").insert(rows);
                if (groupError) {
                  throw new AppError("validation_error", "Nie udalo sie przypisac grup", 400);
                }
              }

              await writeAuditLog("user.bulk_groups_changed", user_id, { group_ids: group_ids ?? [] });
            } else {
              throw new AppError("validation_error", "Nieznana operacja masowa", 400);
            }

            successful_ids.push(user_id);
          } catch {
            failed_ids.push(user_id);
          }
        }

        result = {
          success_count: successful_ids.length,
          failure_count: failed_ids.length,
          successful_ids,
          failed_ids,
        };
        break;
      }

      case "list_users": {
        const authUsers = await fetchAllAuthUsers();

        const { data: profiles, error: profilesError } = await adminClient.from("profiles").select("*");
        const { data: userRoles, error: userRolesError } = await adminClient.from("user_roles").select("*");
        const { data: userGroups, error: userGroupsError } = await adminClient
          .from("user_groups")
          .select("*, groups(name)");

        if (profilesError || userRolesError || userGroupsError) {
          throw new AppError("internal_error", "Nie udalo sie pobrac danych uzytkownikow", 500);
        }

        const profileRows = (profiles ?? []) as ProfileFullRow[];
        const roleRows = (userRoles ?? []) as RoleRow[];
        const groupRows = (userGroups ?? []) as UserGroupRow[];

        const users = authUsers.map((u) => {
          const profile = profileRows.find((p) => p.user_id === u.id);
          const userRolesList = roleRows.filter((r) => r.user_id === u.id).map((r) => r.role);
          const groups = groupRows
            .filter((g) => g.user_id === u.id)
            .map((g) => ({ id: g.group_id, name: g.groups?.name ?? null }));
          return { ...u, profile, roles: userRolesList, groups };
        });

        result = { users };
        break;
      }

      default:
        throw new AppError("validation_error", "Unknown action", 400);
    }

    return jsonResponse(result, 200);
  } catch (error: unknown) {
    // Log the full error for debugging
    if (!(error instanceof AppError) && !(error instanceof RateLimitError)) {
      console.error("[admin-users] unhandled error:", error instanceof Error ? error.message : String(error));
      if (error instanceof Error && error.stack) {
        console.error("[admin-users] stack:", error.stack);
      }
    }

    if (error instanceof RateLimitError) {
      return rateLimitResponse(error.retryAfterSeconds, error.message);
    }
    if (error instanceof AppError) {
      return jsonResponse(
        {
          code: error.code,
          error: error.message,
        },
        error.status,
      );
    }

    return jsonResponse(
      {
        code: "internal_error",
        error: "Wystapil blad serwera",
      },
      500,
    );
  }
});
