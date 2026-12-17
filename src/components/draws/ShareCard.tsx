import { useCallback, useRef } from "react";

const CARD_W = 1080;
const CARD_H = 1080;

export interface ShareCardProps {
  numbers: number[];
  historicalMatches: string;
  historicalValue: string;
}

export default function ShareCard({ numbers, historicalMatches, historicalValue }: ShareCardProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const generate = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.width = CARD_W;
    canvas.height = CARD_H;

    // Gradient background w barwach identyfikacji Predikty (atrament → granat → atrament)
    const grad = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
    grad.addColorStop(0, "#0B1020");
    grad.addColorStop(0.5, "#16233C");
    grad.addColorStop(1, "#0B1020");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    // Title
    ctx.fillStyle = "#E7ECF5";
    ctx.font = "600 48px 'Space Grotesk', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Predikta", CARD_W / 2, 100);

    // Neutralny opis analizy; grafika nie zawiera nazwy gry ani komunikatów promocyjnych.
    ctx.font = "400 28px 'Inter', system-ui, sans-serif";
    ctx.fillStyle = "rgba(231,236,245,0.7)";
    ctx.fillText("Analiza zestawu liczb", CARD_W / 2, 155);

    // Numbers
    const radius = 42;
    const gap = 12;
    const totalW = numbers.length * (radius * 2 + gap) - gap;
    let startX = (CARD_W - totalW) / 2 + radius;
    numbers.forEach((n, i) => {
      const x = startX + i * (radius * 2 + gap);
      const y = 340;

      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      // Canvas nie rozwiązuje var() — czytamy potrójną wartość HSL z computed style.
      ctx.fillStyle = resolveCssHsl("--primary", "#22D3EE");
      ctx.fill();

      ctx.fillStyle = resolveCssHsl("--primary-foreground", "#0B1020");
      ctx.font = "700 32px 'JetBrains Mono', monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(n), x, y);
    });

    // Stats box
    const boxY = 460;
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    roundRect(ctx, 120, boxY, 840, 240, 24);
    ctx.fill();

    ctx.fillStyle = "#E7ECF5";
    ctx.font = "700 56px 'Space Grotesk', system-ui, sans-serif";
    ctx.fillText(historicalMatches, CARD_W / 2, boxY + 80);

    ctx.fillStyle = "rgba(231,236,245,0.8)";
    ctx.font = "400 24px 'Inter', system-ui, sans-serif";
    ctx.fillText("Zgodności w historii", CARD_W / 2, boxY + 125);

    ctx.fillStyle = "#E7ECF5";
    ctx.font = "700 40px 'Space Grotesk', system-ui, sans-serif";
    ctx.fillText(historicalValue, CARD_W / 2, boxY + 195);

    // Widoczne informacje compliance na grafice udostępnianej poza aplikacją.
    ctx.fillStyle = "rgba(231,236,245,0.4)";
    ctx.font = "700 28px 'Inter', system-ui, sans-serif";
    ctx.fillText("18+", CARD_W / 2, 870);

    ctx.fillStyle = "rgba(231,236,245,0.7)";
    ctx.font = "400 20px 'Inter', system-ui, sans-serif";
    ctx.fillText("Dane historyczne · cel informacyjny", CARD_W / 2, 920);

    ctx.fillStyle = "rgba(231,236,245,0.55)";
    ctx.font = "400 18px 'Inter', system-ui, sans-serif";
    ctx.fillText("Brak gwarancji wyniku lub wygranej", CARD_W / 2, 965);
  }, [numbers, historicalMatches, historicalValue]);

  const download = useCallback(() => {
    generate();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    link.download = `predikta-analiza-historyczna-${Date.now()}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }, [generate]);

  const share = useCallback(async () => {
    generate();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    if (!blob) return;
    if (navigator.share && navigator.canShare({ files: [new File([blob], "predikta.png", { type: "image/png" })] })) {
      await navigator.share({ files: [new File([blob], "predikta.png", { type: "image/png" })], title: "Predikta" });
    } else {
      download();
    }
  }, [generate, download]);

  return (
    <div className="flex items-center gap-2">
      <canvas ref={canvasRef} style={{ display: "none" }} />
      <button onClick={download} className="px-3 py-1.5 rounded border text-xs hover:bg-muted">
        Pobierz grafikę
      </button>
      <button onClick={share} className="px-3 py-1.5 rounded bg-primary text-primary-foreground text-xs">
        Udostępnij
      </button>
    </div>
  );
}

/** Canvas nie rozumie `hsl(var(--x))` — zmienna CSS przechowuje potrójną wartość HSL. */
function resolveCssHsl(variable: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
  return value ? `hsl(${value})` : fallback;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
