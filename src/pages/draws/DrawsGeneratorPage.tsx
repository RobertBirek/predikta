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
  generateAntiPopularPick,
  generateBalancedPick,
} from "@/features/domains/draws/utils";
import { frequencyDistribution } from "@/features/domains/draws/stats";
import type { DrawGame } from "@/features/domains/draws/types";
import { PageHeader } from "@/features/shared/ui/PageHeader";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { Dices, Loader2, BookOpen, Star, Sparkles, Shuffle } from "lucide-react";
import { useHasPermission } from "@/hooks/useHasPermission";

function NumberGrid({
  max,
  selected,
  onToggle,
  columns = 10,
}: {
  max: number;
  selected: number[];
  onToggle: (n: number) => void;
  columns?: number;
}) {
  return (
    <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => onToggle(n)}
          className={`h-8 w-full rounded text-xs font-mono font-bold transition-colors ${
            selected.includes(n)
              ? "bg-primary text-primary-foreground shadow-sm"
              : "bg-muted hover:bg-muted/80 text-muted-foreground"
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
  const [wheelBudget, setWheelBudget] = useState(50);
  const [selected, setSelected] = useState<number[]>(() =>
    (searchParams.get("numbers") ?? "")
      .split(",")
      .map((n) => Number(n.trim()))
      .filter((n) => !Number.isNaN(n)),
  );
  const [special, setSpecial] = useState<number[]>([]);
  const [saved, setSaved] = useState(false);
  const [favorited, setFavorited] = useState(false);
  const [savedSetId, setSavedSetId] = useState<string | null>(null);

  const game = games?.find((g: DrawGame) => g.id === gameId);
  const { data: results } = useDrawResults(gameId, 200, 0);

  const freqData = useMemo(() => {
    if (!game || !results?.data?.length) return [];
    const allResults = (results.data as Array<{ main_numbers: number[] }>).map((r) => r.main_numbers);
    return frequencyDistribution(allResults, game.main_numbers_min, game.main_numbers_max);
  }, [game, results]);

  const toggleNumber = useCallback((n: number) => {
    setSelected((prev) => (prev.includes(n) ? prev.filter((x) => x !== n) : [...prev, n]));
  }, []);

  const toggleSpecial = useCallback((n: number) => {
    setSpecial((prev) => (prev.includes(n) ? prev.filter((x) => x !== n) : [...prev, n]));
  }, []);

  const doGenerate = useCallback(() => {
    if (!game) return;
    setSaved(false);
    setFavorited(false);
    setSavedSetId(null);
    if (genMode === "random") {
      setSelected(generateNumbers(game.main_numbers_count, game.main_numbers_min, game.main_numbers_max));
      if (game.special_numbers_count > 0 && game.special_numbers_min != null && game.special_numbers_max != null) {
        setSpecial(generateNumbers(game.special_numbers_count, game.special_numbers_min, game.special_numbers_max));
      } else setSpecial([]);
    } else if (genMode === "pro") {
      setSelected(generateBalancedPick(game.main_numbers_count, game.main_numbers_min, game.main_numbers_max));
      if (game.special_numbers_count > 0 && game.special_numbers_min != null && game.special_numbers_max != null) {
        setSpecial(generateNumbers(game.special_numbers_count, game.special_numbers_min, game.special_numbers_max));
      } else setSpecial([]);
    } else if (genMode === "anti-popular") {
      setSelected(generateAntiPopularPick(game.main_numbers_count, game.main_numbers_min, game.main_numbers_max));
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
      setSelected(generateStatisticalPick(fullFreq, game.main_numbers_count, genMode));
      if (game.special_numbers_count > 0 && game.special_numbers_min != null && game.special_numbers_max != null) {
        setSpecial(generateNumbers(game.special_numbers_count, game.special_numbers_min, game.special_numbers_max));
      } else setSpecial([]);
    }
  }, [game, genMode, freqData]);

  const handleWheel = async () => {
    if (!game) return;
    const wheel = generateWheel(game.main_numbers_max, game.main_numbers_count, 3, wheelBudget);
    for (const nums of wheel.slice(0, 5)) {
      await generateSet.mutateAsync({ game_id: game.id, mode: "wheel", numbers: { main: nums, special: [] } });
    }
    toast.success(`Wygenerowano ${Math.min(wheel.length, 5)} kuponów systemem pokrycia`);
  };

  const handleAddFavorite = async () => {
    if (!game || selected.length === 0) return;
    await addFavorite.mutateAsync({
      game_id: game.id,
      main_numbers: selected,
      special_numbers: special,
      label: `Zestaw ${game.main_numbers_count} z ${game.main_numbers_max}${special.length ? ` + ${special.length}` : ""}`,
    });
    toast.success("Dodano do ulubionych");
    setFavorited(true);
  };

  const handleSave = async () => {
    if (!game || selected.length === 0) return;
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
          <button
            key={g.id}
            onClick={() => {
              setGameId(g.id);
              setSelected([]);
              setSpecial([]);
            }}
            className={`px-3 py-1 rounded text-sm ${gameId === g.id ? "bg-primary text-primary-foreground" : "bg-muted"}`}
          >
            {g.name}
          </button>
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
                System
              </TabsTrigger>
            </TabsList>

            <TabsContent value="pick" className="space-y-3 mt-2">
              <div className="rounded-xl border p-4 space-y-3">
                <h3 className="font-medium text-sm">
                  Wybierz liczby ({selected.length}/{game.main_numbers_count})
                </h3>
                <NumberGrid max={game.main_numbers_max} selected={selected} onToggle={toggleNumber} />
                {game.special_numbers_count > 0 && (
                  <>
                    <h3 className="font-medium text-sm mt-3">
                      Liczby specjalne ({special.length}/{game.special_numbers_count})
                    </h3>
                    <NumberGrid
                      max={game.special_numbers_max!}
                      selected={special}
                      onToggle={toggleSpecial}
                      columns={Math.min(game.special_numbers_max!, 12)}
                    />
                  </>
                )}
              </div>
            </TabsContent>

            <TabsContent value="generate" className="space-y-3 mt-2">
              <div className="rounded-xl border p-4 space-y-3">
                <div className="flex items-center gap-3">
                  <label className="text-sm font-medium">Tryb generowania:</label>
                  <select
                    value={genMode}
                    onChange={(e) => setGenMode(e.target.value as typeof genMode)}
                    className="px-2 py-1 rounded border text-sm bg-background"
                  >
                    <option value="random">Losowy</option>
                    <option value="hot">Hot numbers</option>
                    <option value="cold">Cold numbers</option>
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
                <h3 className="font-medium text-sm">System pokrycia (wheeling)</h3>
                <p className="text-sm text-muted-foreground">
                  Generuje zestawy kuponów tak, aby pokryć jak najwięcej kombinacji przy ograniczonym budżecie. System
                  gwarantuje trafienie co najmniej 3 liczb, jeśli 5 znajdzie się w puli.
                </p>
                <div className="flex items-center gap-3">
                  <label className="text-sm">Budżet (zł):</label>
                  <input
                    type="number"
                    value={wheelBudget}
                    onChange={(e) => setWheelBudget(Number(e.target.value))}
                    min={10}
                    max={500}
                    className="w-24 px-2 py-1 rounded border text-sm bg-background"
                  />
                  <button
                    onClick={handleWheel}
                    className="px-4 py-2 bg-primary text-primary-foreground rounded text-sm flex items-center gap-2"
                  >
                    <Loader2 className="h-4 w-4" /> Generuj system
                  </button>
                </div>
                <div className="text-xs text-amber-600 dark:text-amber-400">
                  ⚠ System pokrycia zwiększa szansę na małą wygraną, ale NIE zmienia ujemnego EV.
                </div>
              </div>
            </TabsContent>
          </Tabs>

          {selected.length > 0 && (
            <div className="flex gap-2 flex-wrap">
              <button
                onClick={handleSave}
                disabled={generateSet.isPending}
                className="px-4 py-2 bg-primary text-primary-foreground rounded text-sm disabled:opacity-50"
              >
                {generateSet.isPending ? "Zapisywanie..." : "Zapisz zestaw"}
              </button>
              <button
                onClick={handleAddFavorite}
                disabled={addFavorite.isPending || favorited}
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
                  Zgadzam się na wysłanie zapisanej kombinacji liczb do providera AI w celu przygotowania wyjaśnienia.
                </span>
              </label>
            </div>
          ) : null}

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:bg-amber-950 dark:border-amber-800">
            <p className="text-sm text-amber-800 dark:text-amber-200">
              Generator służy wyłącznie celom rozrywkowym. Wyniki gier są losowe — żadne narzędzie statystyczne ani AI
              nie jest w stanie ich przewidzieć z gwarantowaną skutecznością. Predikta nie gwarantuje żadnych wygranych.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
