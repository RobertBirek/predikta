import { useMemo, useState, useCallback } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  useAddFavorite,
  useCreateDrawAiExplanation,
  useDrawAiConsent,
  useDrawGames,
  useDrawResults,
  useGenerateSet,
} from "@/features/domains/draws/hooks";
import {
  generateNumbers,
  generateStatisticalPick,
  generateWheel,
  ticketLimits,
  generateAntiPopularPick,
  generateBalancedPick,
} from "@/features/domains/draws/utils";
import { frequencyDistribution } from "@/features/domains/draws/stats";
import type { DrawGame } from "@/features/domains/draws/types";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { GameChoice } from "@/components/draws/DrawScope";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { Dices, Loader2, Star, Sparkles, Shuffle } from "lucide-react";
import { useHasPermission } from "@/hooks/useHasPermission";

function NumberGrid({
  labelledBy,
  max,
  selected,
  onToggle,
  min = 1,
}: {
  labelledBy: string;
  max: number;
  selected: number[];
  onToggle: (n: number) => void;
  min?: number;
}) {
  return (
    <div role="group" aria-labelledby={labelledBy} className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
      {Array.from({ length: max - min + 1 }, (_, i) => i + min).map((n) => (
        <button
          key={n}
          aria-pressed={selected.includes(n)}
          type="button"
          onClick={() => onToggle(n)}
          className={`h-11 w-full rounded-lg text-sm tabular-nums font-semibold focus-visible:outline focus-visible:outline-ring transition-colors ${
            selected.includes(n)
              ? "bg-primary text-primary-foreground shadow-sm"
              : "border bg-background hover:border-primary text-foreground"
          }`}
        >
          {n}
        </button>
      ))}
    </div>
  );
}

export default function DrawsGeneratorPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { data: games } = useDrawGames();
  const generateSet = useGenerateSet();
  const addFavorite = useAddFavorite();
  const { consent, setConsent } = useDrawAiConsent();
  const { allowed: canUseAi, loading: aiPermissionLoading } = useHasPermission("ai.runtime.invoke");
  const createExplanation = useCreateDrawAiExplanation();
  const [gameId, setGameId] = useState<string | null>(searchParams.get("game_id"));
  const [tab, setTab] = useState("pick");
  const [genMode, setGenMode] = useState<"random" | "hot" | "cold" | "balanced" | "anti-popular" | "pro">("random");
  const [wheelLimit, setWheelLimit] = useState(5);
  const [selected, setSelected] = useState<number[]>(() =>
    (searchParams.get("numbers") ?? "")
      .split(",")
      .filter((n) => n.trim() !== "")
      .map(Number)
      .filter((n, i, values) => Number.isInteger(n) && n > 0 && values.indexOf(n) === i),
  );
  const [special, setSpecial] = useState<number[]>([]);
  const [saved, setSaved] = useState(false);
  const [favorited, setFavorited] = useState(false);
  const [savedSetId, setSavedSetId] = useState<string | null>(null);

  const game = games?.find((g: DrawGame) => g.id === gameId);
  const { min: minCount, max: pickCount } = game ? ticketLimits(game) : { min: 0, max: 0 };
  const complete =
    !!game &&
    selected.length >= minCount &&
    selected.length <= pickCount &&
    selected.every((n) => n >= game.main_numbers_min && n <= game.main_numbers_max) &&
    special.length === game.special_numbers_count;
  const { data: results } = useDrawResults(gameId, 200, 0);

  const freqData = useMemo(() => {
    if (!game || !results?.data?.length) return [];
    const allResults = (results.data as Array<{ main_numbers: number[] }>).map((r) => r.main_numbers);
    return frequencyDistribution(allResults, game.main_numbers_min, game.main_numbers_max);
  }, [game, results]);

  const resetSaved = useCallback(() => {
    setSaved(false);
    setFavorited(false);
    setSavedSetId(null);
  }, []);

  const toggleNumber = useCallback(
    (n: number) => {
      resetSaved();
      setSelected((prev) =>
        prev.includes(n) ? prev.filter((x) => x !== n) : prev.length < pickCount ? [...prev, n] : prev,
      );
    },
    [resetSaved, pickCount],
  );

  const toggleSpecial = useCallback(
    (n: number) => {
      resetSaved();
      setSpecial((prev) =>
        prev.includes(n)
          ? prev.filter((x) => x !== n)
          : prev.length < (game?.special_numbers_count ?? 0)
            ? [...prev, n]
            : prev,
      );
    },
    [resetSaved, game],
  );

  const doGenerate = useCallback(() => {
    if (!game) return;
    resetSaved();
    if (genMode === "random") {
      setSelected(generateNumbers(pickCount, game.main_numbers_min, game.main_numbers_max));
      if (game.special_numbers_count > 0 && game.special_numbers_min != null && game.special_numbers_max != null) {
        setSpecial(generateNumbers(game.special_numbers_count, game.special_numbers_min, game.special_numbers_max));
      } else setSpecial([]);
    } else if (genMode === "pro") {
      setSelected(generateBalancedPick(pickCount, game.main_numbers_min, game.main_numbers_max));
      if (game.special_numbers_count > 0 && game.special_numbers_min != null && game.special_numbers_max != null) {
        setSpecial(generateNumbers(game.special_numbers_count, game.special_numbers_min, game.special_numbers_max));
      } else setSpecial([]);
    } else if (genMode === "anti-popular") {
      setSelected(generateAntiPopularPick(pickCount, game.main_numbers_min, game.main_numbers_max));
      if (game.special_numbers_count > 0 && game.special_numbers_min != null && game.special_numbers_max != null) {
        setSpecial(generateNumbers(game.special_numbers_count, game.special_numbers_min, game.special_numbers_max));
      } else setSpecial([]);
    } else {
      if (!freqData.length) {
        toast.error("Brak danych statystycznych. Uruchom synchronizację.");
        return;
      }
      const range = game.main_numbers_max - game.main_numbers_min + 1;
      const fullFreq = Array.from({ length: range }, (_, i) => ({
        number: i + game.main_numbers_min,
        count: freqData.find((f) => f.number === i + game.main_numbers_min)?.observed ?? 0,
      }));
      setSelected(generateStatisticalPick(fullFreq, pickCount, genMode));
      if (game.special_numbers_count > 0 && game.special_numbers_min != null && game.special_numbers_max != null) {
        setSpecial(generateNumbers(game.special_numbers_count, game.special_numbers_min, game.special_numbers_max));
      } else setSpecial([]);
    }
  }, [game, genMode, freqData, resetSaved, pickCount]);

  const handleWheel = async () => {
    if (!game || game.special_numbers_count || game.main_numbers_min !== 1) return;
    const wheel = generateWheel(game.main_numbers_max, pickCount, wheelLimit);
    for (const nums of wheel) {
      await generateSet.mutateAsync({ game_id: game.id, mode: "wheel", numbers: { main: nums, special: [] } });
    }
    toast.success(`Zapisano zestawy (${wheel.length})`);
  };

  const handleAddFavorite = async () => {
    if (!game || !complete) return;
    await addFavorite.mutateAsync({
      game_id: game.id,
      main_numbers: selected,
      special_numbers: special,
      label: `Zestaw ${selected.length} z ${game.main_numbers_max}${special.length ? ` + ${special.length}` : ""}`,
    });
    toast.success("Dodano do ulubionych");
    setFavorited(true);
  };

  const handleSave = async () => {
    if (!game || !complete) return;
    const savedSet = await generateSet.mutateAsync({
      game_id: game.id,
      mode: genMode,
      numbers: { main: selected, special },
    });
    setSavedSetId(savedSet.id);
    toast.success("Zestaw zapisany");
    setSaved(true);
  };

  const handleExplain = async () => {
    if (!savedSetId || !game) return;
    try {
      await createExplanation.mutateAsync({ kind: "generated_set", source_id: savedSetId, consent_given: consent });
      toast.success("Dodano wyjaśnienie AI");
      navigate(`/draws/ai?game_id=${game.id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Nie udało się wygenerować wyjaśnienia AI");
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Generator" description="Generuj zestawy liczb w celach analitycznych i rozrywkowych." />

      <div className="flex gap-2 flex-wrap items-center">
        {games?.map((g: DrawGame) => (
          <GameChoice
            key={g.id}
            active={gameId === g.id}
            onClick={() => {
              if (gameId === g.id) return;
              resetSaved();
              setGameId(g.id);
              setSelected([]);
              setSpecial([]);
            }}
          >
            {g.name}
          </GameChoice>
        ))}
      </div>

      {!game ? (
        <EmptyState
          title="Wybierz grę"
          description="Wybierz grę aby wygenerować zestaw."
          icon={<Dices className="h-8 w-8" />}
        />
      ) : (
        <>
          <header className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-4">
            <h2 className="border-l-4 border-primary pl-3 text-xl font-semibold">{game.name}</h2>
            <p className="text-sm tabular-nums">
              Liczby główne:{" "}
              <strong>
                {minCount !== pickCount && `${minCount}–`}
                {pickCount} z zakresu {game.main_numbers_min}–{game.main_numbers_max}
              </strong>
              {game.special_numbers_count > 0 && (
                <>
                  {" "}
                  · Specjalne:{" "}
                  <strong>
                    {game.special_numbers_count} z zakresu {game.special_numbers_min ?? 1}–{game.special_numbers_max}
                  </strong>
                </>
              )}
            </p>
          </header>
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList>
              <TabsTrigger value="pick">
                <Dices className="h-3.5 w-3.5 mr-1" />
                Wybierz
              </TabsTrigger>
              <TabsTrigger value="generate">
                <Shuffle className="h-3.5 w-3.5 mr-1" />
                Generuj
              </TabsTrigger>
              <TabsTrigger value="wheel">
                <Loader2 className="h-3.5 w-3.5 mr-1" />
                Serie
              </TabsTrigger>
            </TabsList>

            <TabsContent value="pick" className="space-y-3 mt-2">
              <div className="rounded-xl border bg-card p-4 space-y-3">
                <h3 id="main-numbers" aria-live="polite" className="font-medium text-sm tabular-nums">
                  Wybierz liczby ({selected.length}/{pickCount})
                </h3>
                <NumberGrid
                  labelledBy="main-numbers"
                  min={game.main_numbers_min}
                  max={game.main_numbers_max}
                  selected={selected}
                  onToggle={toggleNumber}
                />
                {game.special_numbers_count > 0 && (
                  <>
                    <h3 id="special-numbers" className="font-medium text-sm mt-3">
                      Liczby specjalne ({special.length}/{game.special_numbers_count})
                    </h3>
                    <NumberGrid
                      labelledBy="special-numbers"
                      max={game.special_numbers_max!}
                      selected={special}
                      onToggle={toggleSpecial}
                      min={game.special_numbers_min ?? 1}
                    />
                  </>
                )}
              </div>
            </TabsContent>

            <TabsContent value="generate" className="space-y-3 mt-2">
              <div className="rounded-xl border p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <label htmlFor="generator-mode" className="text-sm font-medium">
                    Tryb generowania:
                  </label>
                  <select
                    id="generator-mode"
                    value={genMode}
                    onChange={(e) => setGenMode(e.target.value as typeof genMode)}
                    className="max-w-full min-h-10 px-2 py-1 rounded border text-sm bg-background"
                  >
                    <option value="random">Losowy</option>
                    <option value="hot">Najczęstsze liczby</option>
                    <option value="cold">Najrzadsze liczby</option>
                    <option value="balanced">Zrównoważony (hot + cold)</option>
                    <option value="pro">Pro (parzystość, suma, bez sekwencji)</option>
                    <option value="anti-popular">Anti-popular (32–49)</option>
                  </select>
                  <button
                    onClick={doGenerate}
                    className="px-4 py-2 bg-primary text-primary-foreground rounded text-sm flex items-center gap-2"
                  >
                    <Shuffle className="h-4 w-4" /> Generuj
                  </button>
                </div>
                {selected.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-3">
                    <span className="font-mono text-lg">{selected.join(", ")}</span>
                    {special.length > 0 && (
                      <span className="font-mono text-lg text-amber-600">| {special.join(", ")}</span>
                    )}
                  </div>
                )}
              </div>
            </TabsContent>

            <TabsContent value="wheel" className="space-y-3 mt-2">
              <div className="rounded-xl border p-4 space-y-3">
                <h3 className="font-medium text-sm">Seria zestawów</h3>
                <p className="text-sm text-muted-foreground">
                  {game.special_numbers_count
                    ? "Serie są dostępne dla gier z jedną pulą liczb."
                    : "Zapisz do pięciu zestawów z kolejnych liczb. Seria nie gwarantuje pokrycia wszystkich kombinacji."}
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <label htmlFor="wheel-budget" className="text-sm">
                    Limit zestawów
                  </label>
                  <input
                    id="wheel-budget"
                    type="number"
                    value={wheelLimit}
                    onChange={(e) => setWheelLimit(Number(e.target.value))}
                    min={1}
                    max={5}
                    className="w-24 px-2 py-1 rounded border text-sm bg-background"
                  />
                  <button
                    onClick={handleWheel}
                    disabled={
                      game.special_numbers_count > 0 ||
                      generateSet.isPending ||
                      !Number.isInteger(wheelLimit) ||
                      wheelLimit < 1 ||
                      wheelLimit > 5
                    }
                    className="px-4 py-2 bg-primary text-primary-foreground rounded text-sm flex items-center gap-2"
                  >
                    <Loader2 className="h-4 w-4" /> Zapisz serię
                  </button>
                </div>
              </div>
            </TabsContent>
          </Tabs>

          {selected.length > 0 && (
            <div className="flex gap-2 flex-wrap">
              <button
                onClick={handleSave}
                disabled={!complete || generateSet.isPending}
                className="px-4 py-2 bg-primary text-primary-foreground rounded text-sm disabled:opacity-50"
              >
                {generateSet.isPending ? "Zapisywanie..." : "Zapisz zestaw"}
              </button>
              <button
                onClick={handleAddFavorite}
                disabled={!complete || addFavorite.isPending || favorited}
                className="px-4 py-2 rounded border text-sm flex items-center gap-2 hover:bg-muted disabled:opacity-50"
              >
                <Star className="h-4 w-4" /> {favorited ? "Dodano" : "Dodaj do ulubionych"}
              </button>
              {saved && savedSetId && canUseAi && (
                <button
                  onClick={handleExplain}
                  className="px-4 py-2 rounded border text-sm flex items-center gap-2 hover:bg-muted"
                >
                  <Sparkles className="h-4 w-4" /> Wyjaśnij AI
                </button>
              )}
            </div>
          )}

          {aiPermissionLoading ? null : canUseAi ? (
            <div className="rounded-xl border p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-muted-foreground" />
                <h3 className="font-medium text-sm">Zgoda na AI</h3>
              </div>
              <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
                <Checkbox checked={consent} onCheckedChange={(checked) => setConsent(checked === true)} />
                <span className="leading-6 text-muted-foreground">
                  Zgadzam się na wysłanie zapisanej kombinacji liczb do providera AI w celu przygotowania wyjaśnienia. W razie błędu dane mogą trafić także do zapasowego dostawcy AI.
                </span>
              </label>
            </div>
          ) : null}

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:bg-amber-950 dark:border-amber-800">
            <p className="text-sm text-amber-800 dark:text-amber-200">
              Predikta to narzędzie analityczne i edukacyjne. Generator liczb (w tym generator AI) służy wyłącznie celom
              rozrywkowym. Wyniki gier liczbowych są losowe — żadne narzędzie statystyczne ani AI nie jest w stanie ich
              przewidzieć z gwarantowaną skutecznością. Predikta nie gwarantuje żadnych wygranych. Korzystaj
              odpowiedzialnie. Tylko dla osób pełnoletnich (18+).
            </p>
          </div>
        </>
      )}
    </div>
  );
}
