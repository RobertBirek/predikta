import { useSearchParams } from "react-router-dom";

export function useDrawFilters() {
  const [params, setParams] = useSearchParams();
  const gameId = params.get("game_id") || null;

  function update(filters: Record<string, string | null>) {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [name, value] of Object.entries(filters)) {
      if (value) next.set(name, value);
      else next.delete(name);
    }
    setParams(next);
  }

  return { params, gameId, update, setGameId: (id: string | null) => update({ game_id: id }) };
}
