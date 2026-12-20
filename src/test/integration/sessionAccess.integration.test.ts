import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { createAnonClient, getServiceClient, getSupabaseAnonKey, getSupabaseUrl } from "./supabaseFixture";

function actor(key: string) {
  return createClient(getSupabaseUrl(), getSupabaseAnonKey(), {
    auth: { persistSession: false, autoRefreshToken: false, storageKey: crypto.randomUUID() },
    global: {
      headers: { Authorization: `Bearer ${process.env[key]}` },
      fetch: (input, init) => fetch(String(input).replace("/rest/v1/", "/"), init),
    },
  });
}

describe.skipIf(process.env.PREDIKTA_TEST_DIRECT_REST !== "1")("dostęp przez PostgREST", () => {
  it("serializuje zmiany kopii domyślnej i zachowuje jedną po wyścigu z usuwaniem", async () => {
    const service = getServiceClient();
    const context = crypto.randomUUID();
    const [a, b, c] = Array.from({ length: 3 }, () => crypto.randomUUID());
    await service
      .from("backup_catalog")
      .insert(
        [a, b, c].map((id) => ({
          id,
          backup_key: id,
          storage_path: id,
          label: id,
          source_kind: "runtime",
          app_version: context,
          db_schema_version: "test",
          is_default_template: id === a,
        })),
      )
      .throwOnError();
    const makeDefault = (id: string) =>
      service.rpc("set_default_backup_template", {
        p_backup_id: id,
        p_app_version: context,
        p_db_schema_version: "test",
        p_actor: "00000000-0000-4000-8000-000000000101",
        p_ip: null,
        p_user_agent: null,
      });
    const results = await Promise.all([makeDefault(b).throwOnError(), makeDefault(c).throwOnError()]);
    expect(results.map((r) => r.data.id)).toEqual([b, c]);
    const before = await service
      .from("backup_catalog")
      .select("id")
      .eq("app_version", context)
      .eq("is_default_template", true)
      .single()
      .throwOnError();
    expect([b, c]).toContain(before.data.id);
    const [change, remove] = await Promise.all([
      makeDefault(a),
      service.from("backup_catalog").delete().eq("id", a).eq("is_default_template", false).select("id").throwOnError(),
    ]);
    const after = await service
      .from("backup_catalog")
      .select("id")
      .eq("app_version", context)
      .eq("is_default_template", true)
      .single()
      .throwOnError();
    if (remove.data.length > 0) {
      expect(change.error?.code).toBe("P0002");
      expect(after.data.id).toBe(before.data.id);
    } else {
      expect(change.error).toBeNull();
      expect(after.data.id).toBe(a);
    }
  });

  it("odmawia AAL1 po zmianie polityki i przepuszcza AAL2 tylko ze zweryfikowanym TOTP", async () => {
    const admin = actor("TEST_ADMIN_AAL2");
    const user = actor("TEST_USER_AAL1");
    const set = (_value: boolean) => admin.rpc("set_mfa_setting", { _key: "mfa_enabled", _value }).throwOnError();
    expect((await createAnonClient().rpc("get_session_policy")).error).toBeTruthy();
    expect((await user.from("app_settings").select("value").eq("key", "mfa_enabled").throwOnError()).data).toEqual([]);
    await admin.rpc("set_mfa_setting", { _key: "mfa_enforced_for_all", _value: true }).throwOnError();
    try {
      expect((await user.rpc("get_session_policy").throwOnError()).data).toEqual({
        enabled: true,
        required: true,
        verified: false,
        age_required: false,
      });
      expect(
        (await actor("TEST_ADMIN_AAL1").rpc("set_mfa_setting", { _key: "mfa_enabled", _value: false })).status,
      ).toBe(403);
      expect((await user.from("profiles").select("user_id")).status).toBe(403);
      // Weryfikacja roli i prawa przed uruchomieniem admin-users, module-notify i survey-notify.
      const permissions = { _user_id: "00000000-0000-4000-8000-000000000101", _permission: "settings.read" };
      const unverified = actor("TEST_ADMIN_AAL1");
      expect((await unverified.from("user_roles").select("role").eq("user_id", permissions._user_id)).status).toBe(403);
      expect((await unverified.rpc("has_permission", permissions)).status).toBe(403);
      expect((await admin.rpc("has_permission", permissions).throwOnError()).data).toBe(true);
      expect((await actor("TEST_OTHER_AAL2").from("profiles").select("user_id")).status).toBe(403);
      expect((await actor("TEST_USER_AAL2").from("profiles").select("user_id").throwOnError()).data).toHaveLength(1);
      const noLevel = actor("TEST_ADMIN_NO_AAL");
      expect((await noLevel.rpc("get_session_policy")).status).toBe(403);
      expect((await noLevel.from("profiles").select("account_status")).status).toBe(403);
      expect((await noLevel.rpc("set_mfa_setting", { _key: "mfa_enabled", _value: false })).status).toBe(403);
    } finally {
      await set(false);
    }
    expect((await user.from("profiles").select("user_id").throwOnError()).data).toHaveLength(1);
  });

  it("podczas wymuszania MFA potwierdza tylko podpisany zakres zadania aktywnego super_admina", async () => {
    const admin = actor("TEST_ADMIN_AAL2");
    const backup = actor("TEST_SCHEDULED_BACKUP");
    const scope = "POST /api/backups/create";
    await admin.rpc("set_mfa_setting", { _key: "mfa_enforced_for_admins", _value: true }).throwOnError();
    try {
      for (const [client, p_scope] of [
        [backup, scope],
        [actor("TEST_SCHEDULED_FX"), "sync_fx_rates"],
      ] as const) {
        const result = await client.rpc("get_scheduler_actor", { p_scope });
        expect(result.error).toBeNull();
        expect(result.data).toBe("00000000-0000-4000-8000-000000000101");
      }
      for (const [client, p_scope] of [
        [createAnonClient(), scope],
        [admin, scope],
        [actor("TEST_ADMIN_AAL1"), scope],
        [backup, "POST /api/backups/restore"],
        [backup, "sync_fx_rates"],
        [actor("TEST_UNAUTHORIZED_SYNC"), "POST /api/draws/sync-current"],
      ] as const) {
        expect((await client.rpc("get_scheduler_actor", { p_scope })).error?.code).toBe("42501");
      }
      expect((await backup.rpc("get_session_policy")).error).toBeTruthy();
      expect((await backup.from("profiles").select("user_id")).data ?? []).toEqual([]);
    } finally {
      await admin.rpc("set_mfa_setting", { _key: "mfa_enabled", _value: false }).throwOnError();
    }
  });

  it.each([
    ["OAuth", "TEST_OAUTH", "00000000-0000-4000-8000-000000000104"],
    ["e-mail bez zapisanego oświadczenia", "TEST_EMAIL_NO_AGE", "00000000-0000-4000-8000-000000000105"],
  ])("%s: dopuszcza dostęp po poświadczeniu przez backend, blokuje zapis bezpośredni", async (_, key, userId) => {
    const user = actor(key);
    const row = { user_id: userId };
    expect((await user.rpc("get_session_policy").throwOnError()).data.age_required).toBe(true);
    expect((await user.from("profiles").select("user_id")).status).toBe(403);
    expect((await user.from("registration_age_attestations").insert(row)).status).toBe(403);
    await getServiceClient()
      .from("registration_age_attestations")
      .upsert(row, { onConflict: "user_id", ignoreDuplicates: true })
      .throwOnError();
    expect((await user.rpc("get_session_policy").throwOnError()).data.age_required).toBe(false);
    expect((await user.from("profiles").select("user_id").single().throwOnError()).data).toEqual(row);
    expect((await user.from("registration_age_attestations").select("*")).status).toBe(403);
  });

  it("zwraca własną nieopublikowaną opinię po zapisie, moderuje odrębnie", async () => {
    const user = actor("TEST_USER_AAL1");
    const row = { user_id: "00000000-0000-4000-8000-000000000102", rating: 4, content: "Test" };
    const { data } = await user.from("reviews").insert(row).select().single().throwOnError();
    expect(data).toMatchObject({ ...row, is_published: false });
    for (const other of [createAnonClient(), actor("TEST_OTHER_AAL2")]) {
      expect((await other.from("reviews").select("id").eq("id", data.id).throwOnError()).data).toEqual([]);
    }
    expect((await user.from("reviews").update({ is_published: true }).eq("id", data.id).select()).data).toEqual([]);
    const admin = actor("TEST_ADMIN_AAL2");
    await admin.from("reviews").update({ is_published: true }).eq("id", data.id).select("id").single().throwOnError();
    expect(
      (await createAnonClient().from("reviews").select("id").eq("id", data.id).single().throwOnError()).data.id,
    ).toBe(data.id);
  });
});
