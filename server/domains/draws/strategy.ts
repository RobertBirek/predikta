import { z } from "zod";
import { ApiError } from "../../backups/errors";

// Only the numerical summary and a fixed intent can enter the external prompt.
const schema = z
  .object({
    consent_given: z.literal(true),
    topic: z.enum(["comparison", "sample", "baseline"]),
    days: z.union([z.literal(7), z.literal(30), z.literal(90)]).optional(),
    experiment: z.enum(["history", "live"]).optional(),
    stats: z
      .array(
        z
          .object({
            name: z.enum([
              "Losowy",
              "Najczęstsze",
              "Najrzadsze",
              "Zrównoważony",
              "Pro",
              "Własny",
              "Anti-popular",
              "System",
              "Ręczny",
              "Inny",
            ]),
            size: z.number().int().min(1).max(20),
            sets: z.number().int().min(1).max(500),
            checks: z.number().int().min(1).max(50000),
            mean: z.number().min(0).max(20),
            baseline: z.number().min(0).max(20),
            peak: z.number().int().min(0).max(20),
          })
          .strict()
          .refine(
            (g) =>
              g.mean <= g.peak &&
              g.peak <= g.size &&
              g.baseline <= g.size &&
              g.sets <= g.checks &&
              g.checks <= 500 * g.sets,
          ),
      )
      .min(1)
      .max(100),
  })
  .strict()
  .refine((s) =>
    s.experiment
      ? s.days === undefined &&
        s.stats.length <= 7 &&
        s.stats.every((g) => g.checks === s.stats[0].checks && g.checks <= 500)
      : s.days !== undefined && s.stats.reduce((n, g) => n + g.sets, 0) <= 100,
  );

export function strategyMessages(body: unknown) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ApiError(400, "validation_error", "Potwierdź zgodę i sprawdź podsumowanie kuponów.");
  const { topic, days, stats, experiment } = parsed.data;
  const prompts = {
    comparison: "Porównaj zapisane tryby. Jeśli jest tylko jeden, zaznacz brak drugiego trybu.",
    sample: "Wyjaśnij ograniczenia próby i zależności między porównaniami.",
    baseline: "Wyjaśnij różnice między zaobserwowaną a oczekiwaną średnią.",
  };
  return [
    {
      role: "system",
      content:
        (experiment === "history"
          ? "To symulacja historyczna oparta na 30 starszych losowaniach. Własny zestaw jest dobrany po fakcie. "
          : experiment === "live"
            ? "To wirtualne zestawy zapisane przed losowaniem, po jednym wyniku na rundę. "
            : "") +
        "Odpowiedz po polsku, do 120 słów. Opisuj wyłącznie statystyki historyczne liczb głównych. Każde porównanie obejmuje zestaw i jedno losowanie w próbie do 500 wyników. size oznacza rozmiar zestawu, sets liczbę zestawów, checks liczbę porównań, mean średnią trafień, baseline średnią oczekiwaną dla losowego zestawu tego rozmiaru, peak maksimum. Próby mogą się różnić i nie są niezależne. Nie zakładaj zakupu ani wygranej. Nie zalecaj gry, nie typuj, nie prognozuj i nie sugeruj przewagi. Zaznacz, że historia nie przewiduje przyszłych losowań.",
    },
    { role: "user", content: JSON.stringify({ question: prompts[topic], days, experiment, stats }) },
  ];
}
