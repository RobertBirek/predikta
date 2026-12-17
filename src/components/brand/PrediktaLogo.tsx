/**
 * Identyfikacja wizualna Predikty.
 *
 * Znak: kula (losowanie) przecięta rosnącym tickiem statystycznym, który
 * wychodzi poza kulę jako "następna liczba" (bursztynowy satelita).
 * Kolory znaku są stałe (asset brandowy) i celowo NIE pochodzą z tokenów
 * motywu — logo nie zmienia się przy rebrandingu kolorów, zgodnie z
 * zasadą neutralności wizualnej (bez identyfikacji operatorów gier).
 */

import { PREDIKTA_BRAND } from "./prediktaBrand";

type PrediktaMarkProps = {
  size?: number;
  className?: string;
  /** Tekst alternatywny; null => dekoracyjny (aria-hidden). */
  alt?: string | null;
};

export function PrediktaMark({ size = 32, className, alt = "Predikta" }: PrediktaMarkProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={className}
      role={alt ? "img" : undefined}
      aria-label={alt ?? undefined}
      aria-hidden={alt ? undefined : true}
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="64" height="64" rx="14" fill={PREDIKTA_BRAND.ink} />
      <circle cx="29" cy="35" r="19" fill={PREDIKTA_BRAND.signal} />
      <path
        d="M19 40 L26 33 L31 37 L44.5 25"
        fill="none"
        stroke={PREDIKTA_BRAND.ink}
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M44.5 25 L49 20.5" fill="none" stroke={PREDIKTA_BRAND.ember} strokeWidth="4.5" strokeLinecap="round" />
      <circle cx="52.5" cy="17" r="4.5" fill={PREDIKTA_BRAND.ember} />
    </svg>
  );
}

type PrediktaLogoProps = {
  size?: number;
  className?: string;
  textClassName?: string;
  alt?: string | null;
};

/** Znak + wordmark "Predikta" (font display). Kolor tekstu dziedziczy z `text-current`. */
export function PrediktaLogo({ size = 28, className, textClassName, alt = null }: PrediktaLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className ?? ""}`}>
      <PrediktaMark size={size} alt={alt} className="shrink-0" />
      <span className={`font-display font-semibold tracking-tight text-current ${textClassName ?? "text-lg"}`}>
        Predikta
      </span>
    </span>
  );
}
