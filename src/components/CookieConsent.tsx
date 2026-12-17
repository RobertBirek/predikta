import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { fetchCookieSettings } from "@/features/cookies/api";
import { setCookieConsent, useCookieConsent } from "@/lib/cookieConsent";

export default function CookieConsent() {
  const consent = useCookieConsent();
  const [settings, setSettings] = useState<{
    enabled: boolean;
    title: string;
    description: string;
    policy_link: string;
  } | null>(null);

  useEffect(() => {
    fetchCookieSettings()
      .then((s) => {
        setSettings(s);
      })
      .catch(() => {
        setSettings(null);
      });
  }, []);

  if (consent !== "undecided" || !settings?.enabled) return null;

  const choose = (value: "accepted" | "rejected") => setCookieConsent(value);

  return (
    <div className="fixed bottom-0 left-0 right-0 z-[100] border-t bg-background/95 backdrop-blur p-4 shadow-lg">
      <div className="container mx-auto flex flex-col items-center gap-4 sm:flex-row sm:justify-between">
        <div className="text-center sm:text-left">
          <p className="text-sm font-medium">{settings.title}</p>
          <p className="text-xs text-muted-foreground mt-1">
            {settings.description}{" "}
            <a href={settings.policy_link} className="underline hover:text-foreground">
              Dowiedz się więcej
            </a>
          </p>
        </div>
        <div className="flex gap-2">
          <Button type="button" size="sm" onClick={() => choose("accepted")}>
            Akceptuję
          </Button>
          <Button type="button" size="sm" onClick={() => choose("rejected")}>
            Odrzucam
          </Button>
        </div>
      </div>
    </div>
  );
}
