import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { fetchCookieSettings } from "@/features/cookies/api";
import { hasConsent, OPEN_COOKIE_SETTINGS, setCookieConsent, useCookieConsent } from "@/lib/cookieConsent";

export default function CookieConsent() {
  const consent = useCookieConsent();
  const [editing, setEditing] = useState(false);
  const [choices, setChoices] = useState([false, false, false]);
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

  useEffect(() => {
    const open = () => {
      setChoices([hasConsent("analytics"), hasConsent("marketing"), hasConsent("personalization")]);
      setEditing(true);
    };
    window.addEventListener(OPEN_COOKIE_SETTINGS, open);
    return () => window.removeEventListener(OPEN_COOKIE_SETTINGS, open);
  }, []);

  if (!editing && (consent !== "undecided" || !settings?.enabled)) return null;
  const close = () => {
    setEditing(false);
    setChoices([false, false, false]);
  };
  const choose = (value: Parameters<typeof setCookieConsent>[0]) => {
    setCookieConsent(value);
    close();
  };

  return (
    <div
      role="region"
      aria-label="Ustawienia cookies"
      className="fixed bottom-0 left-0 right-0 z-[100] max-h-[75dvh] overflow-y-auto border-t bg-background/95 backdrop-blur p-4 shadow-lg"
    >
      <div className="container mx-auto flex flex-col items-center gap-4 sm:flex-row sm:justify-between">
        <div className="text-center sm:text-left">
          <p className="text-sm font-medium">{settings?.title || "Ustawienia cookies"}</p>
          <p className="text-xs text-muted-foreground mt-1">
            {settings?.description || "Wybierz, na co zezwalasz poza technologiami niezbędnymi do działania strony."}{" "}
            <a href="/cookies" className="underline hover:text-foreground">
              Dowiedz się więcej
            </a>
          </p>
          <div className="mt-2 flex flex-wrap gap-3 text-sm">
            {["Analityka", "Marketing i reklamy", "Personalizacja i czat"].map((label, i) => (
              <label key={label} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={choices[i]}
                  onChange={() => setChoices((prev) => prev.map((v, j) => (j === i ? !v : v)))}
                />
                {label}
              </label>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={() => choose("accepted")}>
            Akceptuję
          </Button>
          <Button type="button" size="sm" onClick={() => choose("rejected")}>
            Odrzucam
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => choose(choices.some(Boolean) ? `v2:${choices.map(Number).join("")}` : "rejected")}
          >
            Zapisz wybór
          </Button>
          {editing && consent !== "undecided" && (
            <Button type="button" size="sm" variant="ghost" onClick={close}>
              Anuluj
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
