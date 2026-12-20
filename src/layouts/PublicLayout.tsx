import { useEffect, useState } from "react";
import { Outlet, Link, useLocation } from "react-router-dom";
import { useBranding } from "@/contexts/BrandingContext";
import { PrediktaLogo } from "@/components/brand/PrediktaLogo";
import { Button } from "@/components/ui/button";
import { useThemeSync } from "@/hooks/useThemeSync";
import { type MenuItem } from "@/features/menu/api";
import { Input } from "@/components/ui/input";
import { subscribeToNewsletter } from "@/features/newsletter/api";
import SiteLinks from "@/components/SiteLinks";
import AnnouncementBar from "@/components/AnnouncementBar";
import LiveChatWidget from "@/components/LiveChatWidget";
import { trackPage } from "@/features/section-analytics/api";
import { hasConsent, useCookieConsent } from "@/lib/cookieConsent";

function NewsletterFooter() {
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    try {
      await subscribeToNewsletter(email.trim());
      setDone(true);
    } catch {
      setFailed(true);
    }
  };

  if (done)
    return (
      <p role="status" className="text-xs text-muted-foreground">
        Sprawdź pocztę i potwierdź nowy zapis w ciągu 24 godzin.
      </p>
    );

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap gap-2">
      {failed && <p role="alert">Nie udało się zapisać adresu.</p>}
      <Input
        aria-label="Adres e-mail do newslettera"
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
  const analytics = hasConsent("analytics", cookieConsent);
  const [navbarItems, _setNavbarItems] = useState<MenuItem[]>([]);
  const [footerItems, _setFooterItems] = useState<MenuItem[]>([]);

  useEffect(() => {
    if (!analytics) return;
    let active = true;
    queueMicrotask(() => {
      if (active) void trackPage(location.pathname, "view");
    });
    return () => {
      active = false;
    };
  }, [analytics, location.pathname]);

  return (
    <div
      className="flex min-h-screen flex-col"
      onClickCapture={(e) => {
        if (analytics && (e.target as Element).closest("a,button")) void trackPage(location.pathname, "click");
      }}
    >
      {hasConsent("personalization", cookieConsent) ? <LiveChatWidget /> : null}
      <AnnouncementBar />
      <header className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur">
        <div className="container mx-auto flex min-h-16 flex-wrap items-center justify-between gap-2 px-4 py-2">
          <Link to="/" className="flex min-w-0 max-w-full items-center gap-2" aria-label={branding.appName}>
            {branding.logoHorizontalUrl ? (
              <img src={branding.logoHorizontalUrl} alt="" className="h-8 max-w-full object-contain" />
            ) : (
              <PrediktaLogo size={30} textClassName="hidden min-[380px]:inline text-xl" />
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
          <div className="flex flex-wrap items-center gap-2">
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
            <SiteLinks />
            &copy; {new Date().getFullYear()} {branding.appName}. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
}
