// Shared auth helpers: identity + role checks, and request-IP extraction.

import type { CallerClient } from "./supabaseAdmin.ts";

export type AppRole = "super_admin" | "admin" | "user";

export function getRequestIp(req: Request): string | null {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || null;
  }
  return req.headers.get("x-real-ip");
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** Resolve the calling user from the supplied caller client; throws AuthError on failure. */
export async function requireAuthenticatedUser(callerClient: CallerClient): Promise<{ id: string }> {
  const {
    data: { user },
    error,
  } = await callerClient.auth.getUser();
  if (error || !user) {
    throw new AuthError("Unauthorized", 401);
  }
  const { data, error: policyError } = await callerClient.rpc("get_session_policy");
  if (
    policyError ||
    data?.age_required !== false ||
    typeof data.enabled !== "boolean" ||
    typeof data.verified !== "boolean" ||
    (data.required !== false && !(data.required === true && data.enabled && data.verified))
  ) {
    throw new AuthError("Forbidden", 403);
  }
  return { id: user.id };
}

/** Loads roles for the user and returns the set as a string array. */
export async function loadUserRoles(callerClient: CallerClient, userId: string): Promise<AppRole[]> {
  const { data, error } = await callerClient
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) {
    throw new AuthError("Nie udało się zweryfikować roli użytkownika", 500);
  }
  return (data ?? []).map((row) => row.role as AppRole);
}

/** Throws AuthError(403) if the user does not hold admin or super_admin. */
export async function requireAdminRole(callerClient: CallerClient, userId: string): Promise<void> {
  const roles = await loadUserRoles(callerClient, userId);
  if (!roles.some((r) => r === "admin" || r === "super_admin")) {
    throw new AuthError("Forbidden", 403);
  }
}

/** Throws AuthError(403) if the user does not hold super_admin. */
export async function requireSuperAdminRole(callerClient: CallerClient, userId: string): Promise<void> {
  const roles = await loadUserRoles(callerClient, userId);
  if (!roles.includes("super_admin")) {
    throw new AuthError("Forbidden", 403);
  }
}
