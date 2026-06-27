import { useCallback, useRef } from "react";

const CARD_W = 1080;
const CARD_H = 1080;

export default function ShareCard({
  numbers,
  label,
  hits,
  winnings,
  gameName,
}: {
  numbers: number[];
  label: string;
  hits: string;
  winnings: string;
  gameName: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const generate = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.width = CARD_W;
    canvas.height = CARD_H;

    // Gradient background
    const grad = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
    grad.addColorStop(0, "#1e3a5f");
    grad.addColorStop(0.5, "#2d5a87");
    grad.addColorStop(1, "#1a1a2e");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    // Title
    ctx.fillStyle = "white";
    ctx.font = "bold 48px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Predikta", CARD_W / 2, 100);

    // Subtitle
    ctx.font = "28px system-ui";
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillText("Sprawdź swoje liczby", CARD_W / 2, 155);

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
      ctx.fillStyle = "hsl(var(--primary))";
      ctx.fill();

      ctx.fillStyle = "white";
      ctx.font = "bold 32px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(n), x, y);
    });

    // Stats box
    const boxY = 460;
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    roundRect(ctx, 120, boxY, 840, 240, 24);
    ctx.fill();

    ctx.fillStyle = "#22c55e";
    ctx.font = "bold 56px system-ui";
    ctx.fillText(hits, CARD_W / 2, boxY + 80);

    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.font = "24px system-ui";
    ctx.fillText("trafionych losowań", CARD_W / 2, boxY + 125);

    ctx.fillStyle = "#22c55e";
    ctx.font = "bold 40px system-ui";
    ctx.fillText(winnings, CARD_W / 2, boxY + 195);

    // Footer
    ctx.fillStyle = "rgba(255,255,255,0.4)";
    ctx.font = "20px system-ui";
    ctx.fillText(`Gra: ${gameName} • ${label}`, CARD_W / 2, 920);

    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.font = "16px system-ui";
    ctx.fillText("Wygenerowano w predikta.pl • Cel edukacyjny", CARD_W / 2, 970);
  }, [numbers, label, hits, winnings, gameName]);

  const download = useCallback(() => {
    generate();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    link.download = `predikta-sprawdzone-${Date.now()}.png`;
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
