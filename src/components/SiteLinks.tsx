import { Link } from "react-router-dom";
import { OPEN_COOKIE_SETTINGS } from "@/lib/cookieConsent";

export default function SiteLinks() {
  const administrator = import.meta.env.VITE_PUBLIC_ADMINISTRATOR?.trim();
  return (
    <>
      <nav
        aria-label="Informacje prawne"
        className="flex flex-wrap justify-center gap-4 py-4 text-xs text-muted-foreground underline underline-offset-4"
      >
        <Link to="/terms">Regulamin</Link>
        <Link to="/privacy-policy">Polityka prywatności</Link>
        <Link to="/cookies">Polityka cookies</Link>
        <Link to="/kontakt">Kontakt</Link>
        <Link to="/odpowiedzialna-gra">Odpowiedzialna gra i znaki towarowe</Link>
        <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_COOKIE_SETTINGS))}>
          Ustawienia cookies
        </button>
      </nav>
      {administrator && (
        <address className="text-center text-xs not-italic text-muted-foreground [overflow-wrap:anywhere]">
          Administrator: {administrator}
        </address>
      )}
    </>
  );
}
