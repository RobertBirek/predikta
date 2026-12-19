export function ticketLimits(game: {
  key: string;
  main_numbers_count: number;
  main_numbers_count_min?: number | null;
}) {
  if (game.key === "keno" || game.key === "multi_multi") return { min: 1, max: 10 };
  return { min: game.main_numbers_count_min ?? game.main_numbers_count, max: game.main_numbers_count };
}
