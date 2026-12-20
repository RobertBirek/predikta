import { useSyncExternalStore } from "react";

export type CookieConsent = "undecided" | "accepted" | "rejected" | `v2:${string}`;
type Purpose = "analytics" | "marketing" | "personalization";
const index = { analytics: 3, marketing: 4, personalization: 5 };
let storageFailed = false;

export const COOKIE_CONSENT_STORAGE_KEY = "cookie-consent";
const COOKIE_CONSENT_CHANGE_EVENT = "cookie-consent-changed";
export const OPEN_COOKIE_SETTINGS = "open-cookie-settings";

export function getCookieConsent(): CookieConsent {
  try {
    const value = window.localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
    if (storageFailed) return "rejected";
    if (value === "v2:111") return "accepted";
    if (value === "rejected") return value;
    return value && /^v2:[01]{3}$/.test(value) ? (value as CookieConsent) : "undecided";
  } catch {
    return "undecided";
  }
}

export function setCookieConsent(consent: CookieConsent): void {
  try {
    window.localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, consent === "accepted" ? "v2:111" : consent);
    storageFailed = false;
  } catch {
    storageFailed = true;
    try {
      window.localStorage.removeItem(COOKIE_CONSENT_STORAGE_KEY);
    } catch {
      /* dostęp zablokowany */
    }
  }
  forgetSessionIfRequired();
  window.dispatchEvent(new Event(COOKIE_CONSENT_CHANGE_EVENT));
}

function forgetSessionIfRequired() {
  if (!isTrackingConsentGranted()) {
    try {
      window.sessionStorage.removeItem("session_id");
    } catch {
      /* sesja niedostępna */
    }
  }
}
export function subscribeToCookieConsent(listener: () => void): () => void {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === COOKIE_CONSENT_STORAGE_KEY) {
      forgetSessionIfRequired();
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

export function hasConsent(purpose: Purpose, decision = getCookieConsent()) {
  return decision === "accepted" || (decision.startsWith("v2:") && decision[index[purpose]] === "1");
}
export function isTrackingConsentGranted(): boolean {
  return hasConsent("analytics");
}
