import { supabase } from "@/integrations/supabase/client";

export type CookieConsentSettings = {
  enabled: boolean;
  title: string;
  description: string;
  policy_link: string;
};

export async function fetchCookieSettings(): Promise<CookieConsentSettings> {
  const { data, error } = await supabase.from("cookie_consent_settings").select("*").eq("id", true).single();

  if (error)
    return {
      enabled: true,
      title: "Ta strona używa cookies",
      description: "Używamy plików cookie do analizy ruchu i personalizacji treści.",
      policy_link: "/privacy-policy",
    };
  return {
    enabled: data.enabled,
    title: data.title,
    description: data.description,
    policy_link: data.policy_link,
  } as unknown as CookieConsentSettings;
}

export async function saveCookieSettings(settings: CookieConsentSettings): Promise<void> {
  const { error } = await supabase.from("cookie_consent_settings").upsert({ id: true, ...settings });
  if (error) throw error;
}
