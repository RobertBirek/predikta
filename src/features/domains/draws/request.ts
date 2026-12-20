import { supabase } from "@/integrations/supabase/client";
import { requestId } from "@/lib/requestId";

export async function drawsRequest<T>(
  path: "lab-wallet" | "lab-reports" | "lab" | "reviews" | "report" | "ai/question" | "ai/strategies",
  body?: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
  const token = (await supabase.auth.getSession()).data.session?.access_token;
  if (!token) throw new Error("Brak aktywnej sesji.");
  const response = await fetch("/api/draws/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      ...(path.startsWith("ai/") ? { "Idempotency-Key": requestId() } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal,
    cache: "no-store",
  });
  if (!response.ok) {
    if (response.status === 403) throw new Error("Brak uprawnień do tej operacji.");
    if (response.status === 409)
      throw new Error(
        path.startsWith("ai/")
          ? "To żądanie AI już przyjęto."
          : "Zgłoszenie wymaga ponownego sprawdzenia. Odśwież dane.",
      );
    if (response.status === 429) {
      const problem = await response.json().catch(() => null);
      if (problem?.code === "quota_exceeded" || problem?.error_code === "quota_exceeded")
        throw new Error("Brak dostępnego budżetu AI na to pytanie.");
      throw new Error("Osiągnięto limit zapytań. Spróbuj za minutę.");
    }
    if (path === "ai/strategies")
      throw new Error("Nie udało się pobrać interpretacji DeepSeek. Analiza lokalna pozostaje dostępna.");
    if (response.status === 404 && path === "report") throw new Error("Brak danych dla tej gry w wybranym okresie.");
    throw new Error(
      path === "ai/question"
        ? "Nie udało się uzyskać odpowiedzi. Zapytaj o dane historyczne lub sprawdź konfigurację AI."
        : "Nie udało się zakończyć operacji. Spróbuj ponownie.",
    );
  }
  return response.json();
}
