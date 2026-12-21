# PRED-024 DEV • przegląd wydania w pamięci

ADR-008 §§3–6. Python 3.12, stdlib i niezmienione moduły 021 v1, 022 R2,
023-dev.1 z karty 9FjBRaAGIEYA. Wszystkie dane są syntetyczne. Produkcja NO-GO.

## Interfejs

`release_review.evaluate(**inputs) -> release_preflight.Verdict` przyjmuje
jeden z dwóch dokładnych zestawów argumentów nazwanych.

* `channel="ci", event=CIEvent` kończy się w evaluate_ci. Wynik to VERIFY_ONLY
  lub STOP, etap CI, przyczyna z 021, pole event, plan None.
* `channel="operator", initial=..., middle=..., kit=..., final=...` wymaga
  czterech zwykłych słowników. Nieznany kanał, mieszanie kanałów i dodatkowy
  result powodują STOP na INPUT przed wywołaniem polityki.

1. initial ma dokładnie request i approval (odrębne Intent), manifest (Package),
   evidence (Evidence) i now (datetime). Rekordy pochodzą z release_policy.
   Brak rekordu można przekazać jako None. Odmowa 021 zachowuje reason
   na etapie INITIAL w polu operator. 021 nie zwraca ścieżki błędu.
   Adapter przenosi każde pole rzeczywistego Result, Intent i Package bez
   zmiany wartości. Wzorzec intent pochodzi osobno z approval. BRIDGE sprawdza
   dokładne typy i zgodność v1 przed wywołaniem 022.
2. middle zawiera wyłącznie osobne evidence jako dict zgodny z EVIDENCE R2
   i now. Każdy czas musi mieć dokładny typ datetime, tzinfo UTC i fold=0.
   Obowiązuje okno [valid_from, valid_until) i kolejność initial ≤ middle ≤ final.
3. kit zawiera expected, raw, inventory, before, after, plan, r1, r2, local,
   incoming i opcjonalnie prior zgodnie z release_preflight.md. Dostawca
   przekazuje niezależne wzorce, bajty i odczyty. SHA-256 raw w Package
   identyfikuje dokładne bajty. Odcisk 023 dotyczy uporządkowanych wpisów.
   Plan 023 ma tryb UPGRADE, również dla powrotu. Tylko 022 wywołuje compare.
   Obie obserwacje muszą być pełne, z blokadą i rosnącym numerem.
   Odmowy 022 przechodzą bez zmian. RECOVER i ROLLBACK wymagają full,
   COMPLETE i niezależnego prior z zachowaną historią oraz zgodnymi obrazami.
4. final powtarza pięć pól initial z aktualnych źródeł i zawiera dodatkowo
   uninterrupted (dokładnie True) oraz kit (ponowny obraz całego zestawu
   z tymi samymi kluczami). Po dodatnim 022 brak kompletu, przerwanie
   lub cofnięcie czasu blokują dalsze kroki. Ponowny evaluate_operator
   musi dać identyczny pełny wynik. Adapter porównuje pierwotny obraz kit
   z wejściem po ocenie i obrazem końcowym, uwzględniając typy, kolejność
   sekwencji i zawartość słowników. Zmiana wymaga nowej pełnej oceny.

STOP zawsze ma plan None. Sukces zwraca ten sam Verdict i zamrożony Review
z 022, z decyzją READY_FOR_OPERATOR_REVIEW, operacją, zgodą, próbą, bajtami
manifestu i mapy, wyborem current lub predecessor, stanem, applied i pending.
Adapter niczego nie wykonuje, nie zapisuje i nie zużywa zgody.

## Przykłady syntetyczne dla COORD

```python
from release_review import evaluate
from test_release_review import example, PUSH

ci = evaluate(channel="ci", event=PUSH)  # VERIFY_ONLY
complete = evaluate(**example())         # current, COMPLETE, pending == ()
prefix = evaluate(**example(k=1))        # current, PREFIX, dwa wpisy pending
back = evaluate(**example("ROLLBACK"))   # predecessor, COMPLETE
case = example()
case["final"]["uninterrupted"] = False
blocked = evaluate(**case)               # STOP FINAL INTERRUPTED, plan None
```

## Macierz unittest • test_release_review.Integration

Dane przykładowe używają stałych i konstruktorów danych z test_release_policy
i test_release_preflight. Do izolacji potrzebne są również te pliki.
Oczekiwania są ustalane przed oceną. Każda metoda ma prefiks `test_`.

| Grupa i dalsza część nazwy | Kontrole i oczekiwania |
| --- | --- |
| I01_channels | Trzy PR i trzy push VERIFY_ONLY, niedozwolone flagi i kanały STOP, bez operatora |
| I02_complete_prefix | Pełny ślad 021 → 022 → 023 → 021, dokładne bajty, COMPLETE i oba PREFIX |
| I03_binding, I03_projection | Niezależny wzorzec, wszystkie pola, pojedyncze zmiany, typy, UTC, fold, próba podstawienia, osobne odmowy BRIDGE i POLICY |
| I04_time_evidence | Granice okna, cofnięcie, brak danych, osobne odmowy każdego etapu dla flag i stanu |
| I05_manifest | Suma przed głębokością, UTF-8, cytowanie, duplikaty, poziomy 7/8 FIELDS i 9/3000 ENCODING przed json.loads |
| I06_scope | full, www, api, dziedziczenie, pochodzenie, platforma, poprzednik, kolejność i required |
| I07_sources_resources | 19/10/8 CONFLICT, rozłączne DIRTY, czyste, obie ścieżki, 29 tożsamości, link, urządzenie, restore-drill, granice i niedobory |
| I08_history | MODE i LOCK przed compare, rozbieżności R1/R2, NULL, luka, pliki poza prefiksem, STALE i RACE |
| I09_returns | Obie operacje z osobnymi zgodami i próbami, predecessor, odmowy reuse, PREFIX, skrócenia i niezgodności prior |
| I10_recheck | Dwie poprawne różne tożsamości, zmiana zestawu, brak dowodu, przerwanie, jeden plan wewnętrzny i zero zwróconych |
| I11_registry | AB i BA, jeden zwycięzca, bez przyrostu po przegranej, UNKNOWN blokuje ponowienie |
| I12_repeatability | Niezmienność wejść, źródeł danych i wyników, powtórzenie, bez znacznika prywatnego w logu, odmowa wadliwego kontenera |

Ślad sys.setprofile obserwuje prawdziwe funkcje i rodzica compare.
Wiersz oceny zawiera nazwę, oczekiwany i rzeczywisty wynik skrócony,
kolejność oraz liczniki w kolejności CI, operator 021, 022, 023, plany
wewnętrzne, zwrócone, zużycia atrapy, realne zużycia, realne skutki.
Asercje porównują pełne obiekty w pamięci. Próby samej projekcji pokazują
oddzielnie ślad granicy. Atrapa I11 działa dopiero po ocenach, jej osobne
wiersze kończą się trzema licznikami zużycia atrapy, zużycia i skutków.
Dwa ostatnie są zerami z konstrukcji. Sumy plików przed i po sprawdza COORD.

## Ograniczenia i odbiór

Dostawca odpowiada za niezależność, autentyczność i świeżość danych.
Tylko zwykłe, stabilne wartości kontraktowe bez wykonywalnych obiektów
i równoległych modyfikacji. Ochrona kopii porównawczej odrzuca zagnieżdżenie
kit powyżej 32 krawędzi. Raw pozostaje ciągiem bajtów z limitem JSON R2
równym 8. Błąd pozyskania lub konstrukcji oznacza STOP. Nieoczekiwany wyjątek
przerywa odbiór. Porównanie obrazów nie wykrywa przejściowej podmiany
przywróconej między odczytami. Brak gwarancji rzeczywistej blokady,
odcięcia, trwałej jednorazowości i stanu instancji.

Wyłącznie COORD po przeglądzie i potwierdzeniu izolacji z §3 wykonuje
dwa świeże przebiegi na tych samych bajtach, każdy z 116 metodami bazowymi
oraz 13 metodami integracji, i własne niezależne kontrole I01–I12.
Obowiązują dowody i STOP §6 oraz odrębna decyzja ARCH. Wycofanie przez
pozostawienie trzech plików poza wydaniem. Bez integracji Git i wdrożenia.
