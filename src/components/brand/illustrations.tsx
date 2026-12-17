import type { ReactNode } from "react";

/**
 * System ilustracji stanów Predikty — pochodny znaku: kula, tick, satelita,
 * dashed trajectory. Kolory wyłącznie z tokenów motywu (zmienne HSL),
 * więc ilustracje podążają za rebrandingiem admina i trybem light/dark.
 */

type ArtProps = {
  className?: string;
  width?: number;
};

/** Stan pusty: trajektoria czekająca na pierwszą liczbę. `badge` = opcjonalna ikona kontekstu strony. */
export function EmptyArt({ badge, className, width = 132 }: ArtProps & { badge?: ReactNode }) {
  return (
    <span className={`relative inline-block ${className ?? ""}`} style={{ width }}>
      <svg
        viewBox="0 0 120 96"
        width={width}
        height={(width * 96) / 120}
        fill="none"
        aria-hidden="true"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M14 78C40 70 52 44 78 34"
          stroke="hsl(var(--muted-foreground))"
          strokeOpacity="0.45"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="1 8"
        />
        <circle cx="14" cy="78" r="7" fill="hsl(var(--primary))" />
        <circle cx="88" cy="30" r="17" stroke="hsl(var(--border))" strokeWidth="2" strokeDasharray="4 6" />
        <circle cx="106" cy="14" r="3.5" fill="hsl(var(--chart-2))" />
      </svg>
      {badge && (
        <span
          className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-background p-1.5 text-muted-foreground"
          style={{ left: "73.3%", top: "31.2%" }}
        >
          {badge}
        </span>
      )}
    </span>
  );
}

/** Stan błędu: urwana trajektoria i opadła liczba. */
export function ErrorArt({ className, width = 132 }: ArtProps) {
  return (
    <svg
      viewBox="0 0 120 96"
      width={width}
      height={(width * 96) / 120}
      fill="none"
      aria-hidden="true"
      className={className}
      xmlns="http://www.w3.org/2000/svg"
    >
      <circle cx="52" cy="44" r="21" fill="hsl(var(--primary))" opacity="0.18" />
      <path
        d="M30 32 L44 46 L53 38 L66 56"
        stroke="hsl(var(--destructive))"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M70 62 L76 70"
        stroke="hsl(var(--destructive))"
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray="1 7"
      />
      <circle cx="82" cy="78" r="4" fill="hsl(var(--destructive))" opacity="0.7" />
    </svg>
  );
}

/** Stan ładowania: kula z orbitującym satelitą (animacja `orbit`, reduced-motion safe). */
export function LoadingArt({ className, width = 56 }: ArtProps) {
  return (
    <svg
      viewBox="0 0 96 96"
      width={width}
      height={width}
      fill="none"
      aria-hidden="true"
      className={className}
      xmlns="http://www.w3.org/2000/svg"
    >
      <circle cx="48" cy="48" r="30" stroke="hsl(var(--border))" strokeWidth="2" strokeDasharray="2 8" />
      <circle cx="48" cy="48" r="15" fill="hsl(var(--primary))" />
      <path
        d="M41 51 L46 46 L50 49 L56 42"
        stroke="hsl(var(--background))"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <g className="animate-orbit" style={{ transformOrigin: "48px 48px" }}>
        <circle cx="48" cy="18" r="5" fill="hsl(var(--chart-2))" />
      </g>
    </svg>
  );
}
