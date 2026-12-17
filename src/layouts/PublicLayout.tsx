import { useEffect, useState } from "react";
import { Outlet, Link, useLocation } from "react-router-dom";
import { useBranding } from "@/contexts/BrandingContext";
import { PrediktaLogo } from "@/components/brand/PrediktaLogo";
import { Button } from "@/components/ui/button";
import { useThemeSync } from "@/hooks/useThemeSync";
import { type MenuItem } from "@/features/menu/api";
import { Input } from "@/components/ui/input";
import { subscribeToNewsletter } from "@/features/newsletter/api";
import CookieConsent from "@/components/CookieConsent";
import AnnouncementBar from "@/components/AnnouncementBar";
import LiveChatWidget from "@/components/LiveChatWidget";
import { supabase } from "@/integrations/supabase/client";
import { isTrackingConsentGranted, setCookieConsent, useCookieConsent } from "@/lib/cookieConsent";

function NewsletterFooter() {
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    try {
      await subscribeToNewsletter(email.trim());
      setDone(true);
    } catch {}
  };

  if (done) return <p className="text-xs text-muted-foreground">Dziękujemy za zapis!</p>;

  return (
    <form onSubmit={handleSubmit} className="flex gap-2">
      <Input
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="Twój email"
        className="h-8 text-xs"
        required
      />
      <Button type="submit" size="sm" variant="secondary" className="h-8 text-xs">
        Zapisz się
      </Button>
    </form>
  );
}

export default function PublicLayout() {
  const branding = useBranding();
  useThemeSync();
  const location = useLocation();
  const cookieConsent = useCookieConsent();
  const [navbarItems, _setNavbarItems] = useState<MenuItem[]>([]);
  const [footerItems, _setFooterItems] = useState<MenuItem[]>([]);

  useEffect(() => {
    if (!isTrackingConsentGranted()) return;

    supabase
      .from("page_analytics")
      .insert({
        page: location.pathname,
        event_type: "view",
        session_id: sessionStorage.getItem("session_id") || crypto.randomUUID(),
      })
      .then(() => {
        if (!sessionStorage.getItem("session_id")) {
          sessionStorage.setItem("session_id", crypto.randomUUID());
        }
      });
  }, [cookieConsent, location.pathname]);

  return (
    <div className="flex min-h-screen flex-col">
      {cookieConsent === "accepted" ? <LiveChatWidget /> : null}
      <AnnouncementBar />
      <CookieConsent />
      <header className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur">
        <div className="container mx-auto flex h-16 items-center justify-between px-4">
          <Link to="/" className="flex items-center gap-2">
            {branding.logoHorizontalUrl ? (
              <img src={branding.logoHorizontalUrl} alt={branding.appName} className="h-8" />
            ) : (
              <PrediktaLogo size={30} textClassName="text-xl" alt={branding.appName} />
            )}
          </Link>
          <nav className="hidden md:flex items-center gap-6">
            {navbarItems.map((item) => (
              <Link
                key={item.id}
                to={item.href}
                target={item.is_external ? "_blank" : undefined}
                rel={item.is_external ? "noopener noreferrer" : undefined}
                className="text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <Button variant="ghost" asChild>
              <Link to="/login">Zaloguj się</Link>
            </Button>
            <Button asChild>
              <Link to="/register">Rejestracja</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t bg-muted/30">
        <div className="container mx-auto px-4 py-12">
          <div className="grid gap-8 md:grid-cols-4">
            <div>
              <h3 className="text-sm font-semibold mb-3">{branding.appName}</h3>
              <p className="text-xs text-muted-foreground mb-4">{branding.appDescription}</p>
              <NewsletterFooter />
            </div>
            <div>
              <h3 className="text-sm font-semibold mb-3">Menu</h3>
              <ul className="space-y-2 text-xs text-muted-foreground">
                {footerItems.map((item) => (
                  <li key={item.id}>
                    <Link
                      to={item.href}
                      target={item.is_external ? "_blank" : undefined}
                      rel={item.is_external ? "noopener noreferrer" : undefined}
                      className="hover:text-foreground transition-colors"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-semibold mb-3">Konto</h3>
              <ul className="space-y-2 text-xs text-muted-foreground">
                <li>
                  <Link to="/login" className="hover:text-foreground transition-colors">
                    Zaloguj się
                  </Link>
                </li>
                <li>
                  <Link to="/register" className="hover:text-foreground transition-colors">
                    Rejestracja
                  </Link>
                </li>
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-semibold mb-3">Informacje</h3>
              <ul className="space-y-2 text-xs text-muted-foreground">
                <li>
                  <Link to="/terms" className="hover:text-foreground transition-colors">
                    Regulamin
                  </Link>
                </li>
                <li>
                  <Link to="/privacy-policy" className="hover:text-foreground transition-colors">
                    Polityka prywatności
                  </Link>
                </li>
              </ul>
            </div>
          </div>
          <div className="mt-8 border-t pt-6 text-center text-xs text-muted-foreground">
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto p-0 text-xs"
              onClick={() => setCookieConsent("undecided")}
            >
              Ustawienia cookies
            </Button>
            <span className="mx-2">|</span>
            &copy; {new Date().getFullYear()} {branding.appName}. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
}
