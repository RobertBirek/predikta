import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // Verify caller is admin
    const authHeader = req.headers.get("Authorization")!;
    const callerClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user: caller } } = await callerClient.auth.getUser();
    if (!caller) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Check admin role
    const { data: roles } = await callerClient.from("user_roles").select("role").eq("user_id", caller.id);
    const isAdmin = roles?.some((r: any) => r.role === "admin" || r.role === "super_admin");
    if (!isAdmin) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { action, ...params } = await req.json();

    const ensureLastSuperAdminSafe = async (targetUserId: string, nextRole?: string) => {
      const { data: currentRoles } = await adminClient.from("user_roles").select("role").eq("user_id", targetUserId);
      const wasSuperAdmin = currentRoles?.some((r: any) => r.role === "super_admin");
      const willBeSuperAdmin = nextRole === "super_admin";

      if (wasSuperAdmin && !willBeSuperAdmin) {
        const { data: allSuperAdmins } = await adminClient.from("user_roles").select("user_id").eq("role", "super_admin");
        if ((allSuperAdmins?.length || 0) <= 1) {
          throw new Error("Nie można odebrać roli ostatniemu super_adminowi");
        }
      }
    };

    let result: any;

    switch (action) {
      case "create_user": {
        const { email, password, first_name, last_name, role } = params;
        // Check duplicate email
        const { data: existingUsers } = await adminClient.auth.admin.listUsers();
        const exists = existingUsers?.users?.find((u: any) => u.email === email);
        if (exists) {
          return new Response(JSON.stringify({ error: "Użytkownik z tym adresem email już istnieje" }), {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        const { data: newUser, error: createError } = await adminClient.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { first_name, last_name },
        });
        if (createError) throw createError;

        // Assign role if different from default
        if (role && role !== "user") {
          await adminClient.from("user_roles").insert({ user_id: newUser.user.id, role });
        }

        result = { user: newUser.user };
        break;
      }

      case "invite_user": {
        const { email } = params;
        const { data: existingUsers } = await adminClient.auth.admin.listUsers();
        const exists = existingUsers?.users?.find((u: any) => u.email === email);
        if (exists) {
          return new Response(JSON.stringify({ error: "Użytkownik z tym adresem email już istnieje" }), {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        const { data: invited, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(email);
        if (inviteError) throw inviteError;
        result = { user: invited.user };
        break;
      }

      case "deactivate_user": {
        const { user_id } = params;
        await ensureLastSuperAdminSafe(user_id, "admin");
        await adminClient.from("profiles").update({ account_status: "inactive" }).eq("user_id", user_id);
        result = { success: true };
        break;
      }

      case "activate_user": {
        const { user_id } = params;
        await adminClient.from("profiles").update({ account_status: "active" }).eq("user_id", user_id);
        result = { success: true };
        break;
      }

      case "suspend_user": {
        const { user_id } = params;
        await ensureLastSuperAdminSafe(user_id, "admin");
        await adminClient.from("profiles").update({ account_status: "suspended" }).eq("user_id", user_id);
        result = { success: true };
        break;
      }

      case "soft_delete_user": {
        const { user_id } = params;
        await ensureLastSuperAdminSafe(user_id, "admin");
        await adminClient.from("profiles").update({ deleted_at: new Date().toISOString(), account_status: "inactive" }).eq("user_id", user_id);
        result = { success: true };
        break;
      }

      case "restore_user": {
        const { user_id } = params;
        await adminClient.from("profiles").update({ deleted_at: null, account_status: "active" }).eq("user_id", user_id);
        result = { success: true };
        break;
      }

      case "reset_user_password": {
        const { user_id, new_password } = params;
        const { error: pwError } = await adminClient.auth.admin.updateUserById(user_id, { password: new_password });
        if (pwError) throw pwError;
        result = { success: true };
        break;
      }

      case "update_user_role": {
        const { user_id, role } = params;
        await ensureLastSuperAdminSafe(user_id, role);

        if (user_id === caller.id && role === "user") {
          throw new Error("Nie możesz odebrać sobie dostępu administracyjnego");
        }

        await adminClient.from("user_roles").delete().eq("user_id", user_id);
        const { error: roleError } = await adminClient.from("user_roles").insert({ user_id, role });
        if (roleError) throw roleError;
        result = { success: true };
        break;
      }

      case "assign_groups": {
        const { user_id, group_ids } = params;
        // Remove existing groups
        await adminClient.from("user_groups").delete().eq("user_id", user_id);
        // Add new groups
        if (group_ids?.length) {
          const rows = group_ids.map((gid: string) => ({ user_id, group_id: gid }));
          const { error: groupError } = await adminClient.from("user_groups").insert(rows);
          if (groupError) throw groupError;
        }
        result = { success: true };
        break;
      }

      case "bulk_user_operation": {
        const { operation, user_ids, role, group_ids } = params;
        if (!Array.isArray(user_ids) || user_ids.length === 0) {
          return new Response(JSON.stringify({ error: "Brak użytkowników do aktualizacji" }), {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        const successful_ids: string[] = [];
        const failed_ids: string[] = [];

        for (const user_id of user_ids) {
          try {
            if (operation === "activate") {
              await adminClient.from("profiles").update({ account_status: "active" }).eq("user_id", user_id);
            } else if (operation === "deactivate") {
              await ensureLastSuperAdminSafe(user_id, "admin");
              await adminClient.from("profiles").update({ account_status: "inactive" }).eq("user_id", user_id);
            } else if (operation === "suspend") {
              await ensureLastSuperAdminSafe(user_id, "admin");
              await adminClient.from("profiles").update({ account_status: "suspended" }).eq("user_id", user_id);
            } else if (operation === "update_role") {
              if (!role) throw new Error("Brak roli docelowej");
              await ensureLastSuperAdminSafe(user_id, role);
              await adminClient.from("user_roles").delete().eq("user_id", user_id);
              const { error: roleError } = await adminClient.from("user_roles").insert({ user_id, role });
              if (roleError) throw roleError;
            } else if (operation === "assign_groups") {
              await adminClient.from("user_groups").delete().eq("user_id", user_id);
              if (group_ids?.length) {
                const rows = group_ids.map((gid: string) => ({ user_id, group_id: gid }));
                const { error: groupError } = await adminClient.from("user_groups").insert(rows);
                if (groupError) throw groupError;
              }
            } else {
              throw new Error("Nieznana operacja masowa");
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
        const { data: authUsers } = await adminClient.auth.admin.listUsers();
        const { data: profiles } = await adminClient.from("profiles").select("*");
        const { data: userRoles } = await adminClient.from("user_roles").select("*");
        const { data: userGroups } = await adminClient.from("user_groups").select("*, groups(name)");

        const users = authUsers?.users?.map((u: any) => {
          const profile = profiles?.find((p: any) => p.user_id === u.id);
          const roles = userRoles?.filter((r: any) => r.user_id === u.id).map((r: any) => r.role) || [];
          const groups = userGroups?.filter((g: any) => g.user_id === u.id).map((g: any) => ({
            id: g.group_id,
            name: g.groups?.name,
          })) || [];
          return { ...u, profile, roles, groups };
        }) || [];

        result = { users };
        break;
      }

      default:
        return new Response(JSON.stringify({ error: "Unknown action" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
    }

    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error: any) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
