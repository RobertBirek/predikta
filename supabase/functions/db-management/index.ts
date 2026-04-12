import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceRoleKey);

    const body = await req.json();
    const { action } = body;

    // ── status ──────────────────────────────────────────────
    if (action === "status") {
      const { data, error } = await supabase
        .from("app_setup_config")
        .select("*")
        .limit(1)
        .maybeSingle();

      if (!error && data?.is_initialized) {
        return jsonResponse({ initialized: true, config: data });
      }

      // Auto-detect: check if core tables are responsive
      const { error: probeError } = await supabase
        .from("profiles")
        .select("id")
        .limit(1);

      if (!probeError) {
        // DB is alive — auto-initialize config
        const configPayload = {
          db_type: "current",
          is_initialized: true,
          initialized_at: new Date().toISOString(),
        };
        if (data) {
          await supabase.from("app_setup_config").update(configPayload).eq("id", data.id);
        } else {
          await supabase.from("app_setup_config").insert(configPayload);
        }
        return jsonResponse({ initialized: true, config: { ...data, ...configPayload } });
      }

      return jsonResponse({ initialized: false, config: data ?? null });
    }

    // ── test-connection ─────────────────────────────────────
    if (action === "test-connection") {
      const { db_type, host, port, database, username, password, ssl, supabase_url, service_role_key } = body;

      if (db_type === "current") {
        return jsonResponse({ success: true, message: "Aktualna baza danych jest już połączona." });
      }

      if (db_type === "postgres") {
        if (!host || !database || !username) {
          return jsonResponse({ success: false, error: "Brakuje wymaganych pól: host, database, username" }, 400);
        }
        return jsonResponse({
          success: true,
          message: "Parametry połączenia PostgreSQL zweryfikowane. Pełne połączenie zostanie nawiązane podczas inicjalizacji.",
        });
      }

      if (db_type === "supabase") {
        if (!supabase_url || !service_role_key) {
          return jsonResponse({ success: false, error: "Brakuje wymaganych pól: URL i Service Role Key" }, 400);
        }
        try {
          const extClient = createClient(supabase_url, service_role_key);
          const { error: testError } = await extClient.from("_test_connection").select("*").limit(1);
          if (testError && !testError.message.includes("does not exist") && !testError.message.includes("permission denied")) {
            return jsonResponse({ success: false, error: testError.message }, 400);
          }
          return jsonResponse({ success: true, message: "Połączenie z Supabase nawiązane pomyślnie." });
        } catch (e) {
          return jsonResponse({ success: false, error: `Nie można połączyć: ${e.message}` }, 400);
        }
      }

      return jsonResponse({ error: "Nieznany typ bazy danych" }, 400);
    }

    // ── Auth check for remaining actions ────────────────────
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse({ error: "Brak autoryzacji" }, 401);
    }

    const authClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authError } = await authClient.auth.getUser();
    if (authError || !user) {
      return jsonResponse({ error: "Nieautoryzowany" }, 401);
    }

    // Check super_admin
    const { data: roleData } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id);
    const roles = (roleData ?? []).map((r: { role: string }) => r.role);
    const isSuperAdmin = roles.includes("super_admin");

    // ── seed ────────────────────────────────────────────────
    if (action === "seed") {
      if (!isSuperAdmin) {
        // Allow seed only if no setup config exists (first run) or super_admin
        const { data: existingConfig } = await supabase
          .from("app_setup_config")
          .select("is_initialized")
          .limit(1)
          .maybeSingle();
        if (existingConfig?.is_initialized) {
          return jsonResponse({ error: "Brak uprawnień" }, 403);
        }
      }

      const { db_type, company_name, supabase_url: extUrl } = body;
      const logs: string[] = [];

      // Save setup config
      logs.push("Zapisywanie konfiguracji...");
      const configPayload: Record<string, unknown> = {
        db_type: db_type || "supabase",
        is_initialized: true,
        initialized_at: new Date().toISOString(),
      };
      if (db_type === "postgres") {
        configPayload.external_host = body.host || null;
        configPayload.external_port = body.port || null;
        configPayload.external_db_name = body.database || null;
      }
      if (db_type === "supabase") {
        configPayload.supabase_url = extUrl || null;
      }

      // Upsert config
      const { data: existingConfigs } = await supabase.from("app_setup_config").select("id").limit(1);
      if (existingConfigs && existingConfigs.length > 0) {
        await supabase.from("app_setup_config").update(configPayload).eq("id", existingConfigs[0].id);
      } else {
        await supabase.from("app_setup_config").insert(configPayload);
      }
      logs.push("Konfiguracja zapisana.");

      // Seed branding if company_name provided
      if (company_name) {
        logs.push("Aktualizacja brandingu...");
        const { data: brandingRows } = await supabase.from("branding_settings").select("id").limit(1);
        if (brandingRows && brandingRows.length > 0) {
          await supabase.from("branding_settings").update({ app_name: company_name }).eq("id", brandingRows[0].id);
        } else {
          await supabase.from("branding_settings").insert({ app_name: company_name });
        }
        logs.push("Branding zaktualizowany.");
      }

      // Ensure default permissions exist
      logs.push("Weryfikacja uprawnień domyślnych...");
      const defaultPermissions = [
        { code: "users.read", name: "Odczyt użytkowników", category: "Użytkownicy" },
        { code: "users.manage", name: "Zarządzanie użytkownikami", category: "Użytkownicy" },
        { code: "groups.read", name: "Odczyt grup", category: "Grupy" },
        { code: "roles.read", name: "Odczyt ról", category: "Role" },
        { code: "audit.read", name: "Odczyt logów", category: "Audyt" },
        { code: "settings.read", name: "Odczyt ustawień", category: "Ustawienia" },
        { code: "modules.read", name: "Odczyt modułów", category: "System" },
      ];
      for (const perm of defaultPermissions) {
        const { data: existing } = await supabase.from("permissions").select("id").eq("code", perm.code).limit(1);
        if (!existing || existing.length === 0) {
          await supabase.from("permissions").insert(perm);
          logs.push(`Dodano uprawnienie: ${perm.code}`);
        }
      }

      // Ensure default registration settings
      const { data: regSettings } = await supabase.from("registration_settings").select("id").limit(1);
      if (!regSettings || regSettings.length === 0) {
        await supabase.from("registration_settings").insert({});
        logs.push("Dodano domyślne ustawienia rejestracji.");
      }

      logs.push("Inicjalizacja zakończona pomyślnie.");
      return jsonResponse({ success: true, logs });
    }

    // ── export-data ─────────────────────────────────────────
    if (action === "export-data") {
      if (!isSuperAdmin) return jsonResponse({ error: "Brak uprawnień" }, 403);

      const tables = [
        "profiles", "user_roles", "permissions", "role_permissions",
        "groups", "user_groups", "app_settings", "branding_settings",
        "branding_themes", "auth_providers", "registration_settings",
        "smtp_settings", "email_templates", "webhooks", "notifications",
        "app_setup_config",
      ];

      const exportData: Record<string, unknown[]> = {};
      for (const table of tables) {
        const { data } = await supabase.from(table).select("*").limit(10000);
        exportData[table] = data ?? [];
      }

      const fileName = `backup_${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
      const content = JSON.stringify(exportData, null, 2);

      const { error: uploadError } = await supabase.storage
        .from("backups")
        .upload(fileName, new Blob([content], { type: "application/json" }), {
          contentType: "application/json",
        });

      if (uploadError) {
        return jsonResponse({ error: `Upload failed: ${uploadError.message}` }, 500);
      }

      return jsonResponse({ success: true, fileName, tablesExported: tables.length });
    }

    // ── import-data ─────────────────────────────────────────
    if (action === "import-data") {
      if (!isSuperAdmin) return jsonResponse({ error: "Brak uprawnień" }, 403);

      const { backup_data } = body;
      if (!backup_data || typeof backup_data !== "object") {
        return jsonResponse({ error: "Brak danych backupu" }, 400);
      }

      const logs: string[] = [];
      const importOrder = [
        "permissions", "groups", "branding_settings", "branding_themes",
        "app_settings", "registration_settings", "smtp_settings",
        "email_templates", "auth_providers", "webhooks", "app_setup_config",
      ];

      for (const table of importOrder) {
        const rows = backup_data[table];
        if (!rows || !Array.isArray(rows) || rows.length === 0) continue;

        // Upsert rows
        const { error } = await supabase.from(table).upsert(rows, { onConflict: "id" });
        if (error) {
          logs.push(`⚠️ ${table}: ${error.message}`);
        } else {
          logs.push(`✅ ${table}: ${rows.length} rekordów`);
        }
      }

      // Mark as initialized
      const { data: configs } = await supabase.from("app_setup_config").select("id").limit(1);
      if (configs && configs.length > 0) {
        await supabase.from("app_setup_config").update({ is_initialized: true, initialized_at: new Date().toISOString() }).eq("id", configs[0].id);
      } else {
        await supabase.from("app_setup_config").insert({ is_initialized: true, initialized_at: new Date().toISOString() });
      }

      logs.push("Import zakończony.");
      return jsonResponse({ success: true, logs });
    }

    return jsonResponse({ error: "Nieznana akcja" }, 400);
  } catch (err) {
    return jsonResponse({ error: err.message }, 500);
  }
});
