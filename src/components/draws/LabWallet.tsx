import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { drawsRequest } from "@/features/domains/draws/request";
import { portfolio, firstDay, type Wallet } from "@/features/domains/draws/wallet";
import { decimal } from "@/features/domains/draws/personalReport";
const pln = new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" });
const money = (n: number | null) => (n === null ? "—" : pln.format(n / 100));
export function LabWallet({ gameId }: { gameId: string }) {
  const q = useQuery({
    queryKey: ["draws", "lab-wallet", gameId],
    queryFn: ({ signal }) => drawsRequest<Wallet>("lab-wallet", { game_id: gameId }, signal),
    refetchInterval: 300000,
    staleTime: 60000,
    retry: 1,
  });
  const [length, setLength] = useState(30);
  const [price, setPrice] = useState<string>();
  const [name, select] = useState("Pro");
  if (!q.data)
    return q.isError ? (
      <Button onClick={() => void q.refetch()}>Nie udało się pobrać wyników. Ponów</Button>
    ) : (
      <p role="status">Zliczam rundy…</p>
    );
  const data = q.data,
    input = price ?? String(data.price ?? "").replace(".", ",");
  const rows = portfolio(data, length, input);
  const focus = rows.find((r) => r.name === name) ?? rows[0];
  const series = focus?.trend ?? [];
  const top = Math.max(1, ...series.flatMap((d) => [d.mean, d.control]));
  const x = (day: string) => 8 + 584 * (1 - (Date.parse(data.today) - Date.parse(day)) / 86400000 / (length - 1));
  const y = (v: number) => 106 - (96 * v) / top;
  return (
    <section className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold">Ranking i wirtualny portfel</h4>
        <div className="flex gap-1">
          {[7, 30, 90].map((n) => (
            <Button
              type="button"
              key={n}
              size="sm"
              variant={n === length ? "default" : "outline"}
              aria-pressed={n === length}
              onClick={() => setLength(n)}
            >
              {n} dni
            </Button>
          ))}
        </div>
      </div>
      {q.isError && <p role="alert">Odświeżenie nie powiodło się. Pokazujemy poprzednie dane.</p>}
      <p>
        {firstDay(data.today, length)} – {data.today} · czas warszawski · tylko zestawy zapisane przed losowaniem
      </p>
      {!focus ? (
        <p>Brak rozliczonych rund w tym okresie.</p>
      ) : (
        <>
          <div className="rounded-lg border p-3 space-y-2">
            <label className="flex flex-wrap items-center gap-2">
              Średnia trafień narastająco
              <select
                className="rounded border bg-background p-2"
                value={focus.name}
                onChange={(e) => select(e.target.value)}
              >
                {rows.map((r) => (
                  <option key={r.name}>{r.name}</option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap gap-4 font-medium tabular-nums">
              <span className="text-primary">
                ● {focus.name} {decimal(focus.mean)}
              </span>
              <span>┄ Losowy {decimal(focus.mean - focus.delta)}</span>
            </div>
            {series.length > 1 ? (
              <>
                <svg
                  viewBox="0 0 600 116"
                  className="w-full"
                  role="img"
                  aria-label="Średnia trafień na koniec każdego dnia z rundami, od zera do najwyższej średniej"
                >
                  {[10, 58, 106].map((v) => (
                    <path key={v} d={"M8 " + v + " H592"} stroke="currentColor" opacity=".15" />
                  ))}
                  {(["mean", "control"] as const).map((k) => (
                    <g key={k} className={k === "mean" ? "text-primary" : "text-foreground"}>
                      <polyline
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeDasharray={k === "mean" ? undefined : "5 5"}
                        points={series.map((d) => x(d.day) + "," + y(d[k])).join(" ")}
                      />
                      {series.map((d) => (
                        <circle key={d.day} cx={x(d.day)} cy={y(d[k])} r="3" fill="currentColor">
                          <title>
                            {d.day} · {decimal(d[k])}
                          </title>
                        </circle>
                      ))}
                    </g>
                  ))}
                </svg>
                <div className="flex justify-between text-xs">
                  <span>{firstDay(data.today, length)}</span>
                  <span>{data.today}</span>
                </div>
              </>
            ) : (
              <p>Wykres pojawi się po rozliczeniu rund z dwóch różnych dni.</p>
            )}
            <p className="text-muted-foreground">
              {focus.n} rund · dni z wynikami: {series.length} z {length}.{" "}
              {focus.n < 30
                ? "Mała próba. Pojedyncze wyniki mogą silnie zmienić ranking."
                : "Większa próba ogranicza wpływ pojedynczej rundy."}{" "}
              Wyniki historyczne nie przewidują przyszłych losowań.
            </p>
          </div>
          <label className="flex flex-wrap items-center gap-2">
            Koszt zestawu (zł)
            <input
              className="w-24 rounded border bg-background p-2"
              inputMode="decimal"
              value={input}
              onChange={(e) => setPrice(e.target.value)}
            />
          </label>
          {!focus.expense && <p role="alert">Podaj koszt od 0,01 do 99 999,99 zł.</p>}
          <p className="text-muted-foreground">
            Symulacja bez wpłat i wypłat.{" "}
            {data.price !== null ? "Wstępny koszt pochodzi z bieżącego opisu gry i może być ceną minimalną. " : ""}Jedna
            cena obowiązuje przez cały okres. Zmiana kosztu nie mnoży nagród.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-right text-xs tabular-nums [&_td]:p-2 [&_th]:p-2">
              <caption className="text-left pb-2">
                Według średniej trafień głównych · Δ względem kuponu losowego w tych samych rundach
              </caption>
              <thead>
                <tr>
                  {["Strategia", "Rundy", "Średnia", "Δ", "Koszt", "Wygrane", "Bilans", "ROI"].map((h) => (
                    <th key={h} className="first:text-left">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.name} className={r.name === focus.name ? "bg-muted" : "border-t"}>
                    <th scope="row" className="text-left">
                      <button className="text-primary underline" onClick={() => select(r.name)} type="button">
                        {r.name}
                      </button>
                    </th>
                    <td>{r.n}</td>
                    <td>{decimal(r.mean)}</td>
                    <td>{decimal(r.delta)}</td>
                    <td>{money(r.expense || null)}</td>
                    <td>{money(r.prize)}</td>
                    <td>{money(r.balance)}</td>
                    <td>{r.roi === null ? "—" : decimal(r.roi) + "%"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground whitespace-normal">
            {data.canPrice
              ? "Wygrane brutto według kwot jednostkowych. ROI to bilans podzielony przez koszt. Kreska oznacza brak pełnej wyceny lub kosztu."
              : "Dla tej gry same typy główne i dostępne tabele nie wystarczają do wyceny wygranych."}
          </p>
        </>
      )}
    </section>
  );
}
