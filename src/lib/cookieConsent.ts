import { useSyncExternalStore } from "react";

export type CookieConsent = "undecided" | "accepted" | "rejected";

export const COOKIE_CONSENT_STORAGE_KEY = "cookie-consent";
const COOKIE_CONSENT_CHANGE_EVENT = "cookie-consent-changed";

export function getCookieConsent(): CookieConsent {
  try {
    const value = window.localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
    return value === "accepted" || value === "rejected" ? value : "undecided";
  } catch {
    return "undecided";
  }
}

export function setCookieConsent(consent: CookieConsent): void {
  try {
    window.localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, consent);
  } catch {
    // A storage failure must not be interpreted as consent.
  }

  window.dispatchEvent(new Event(COOKIE_CONSENT_CHANGE_EVENT));
}

export function subscribeToCookieConsent(listener: () => void): () => void {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === COOKIE_CONSENT_STORAGE_KEY) {
      listener();
    }
  };

  window.addEventListener(COOKIE_CONSENT_CHANGE_EVENT, listener);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(COOKIE_CONSENT_CHANGE_EVENT, listener);
    window.removeEventListener("storage", handleStorage);
  };
}

export function useCookieConsent(): CookieConsent {
  return useSyncExternalStore(subscribeToCookieConsent, getCookieConsent, () => "undecided");
}

export function isTrackingConsentGranted(): boolean {
  return getCookieConsent() === "accepted";
}
