# PRED-023 • kontrakt DEV • 023-dev.1

Python 3.12, wyłącznie biblioteka standardowa. Wszystkie dane testowe są
syntetyczne. Identyfikatory odpowiadają wymaganiom §4 aneksu i rozstrzygnięciom
§3 ADR-005. Wyniki historyczne pozostają bez zmian.

## Granica zaufania

Wywołujący przekazuje niezależnie ustalony Plan i obserwacje. Plan zawiera
identyfikator celu, rewizję i drzewo Git (40 małych cyfr hex każde), tryb,
liczbę wymaganych początkowych wpisów i niepustą uporządkowaną krotkę Entry.
N to długość tej krotki. Plan jest punktem odniesienia dla obu kontroli.
Moduł nie potwierdza pochodzenia planu, zgodności Git z manifestem, tożsamości
instancji, świeżości odczytu ani rzeczywistego utrzymania blokady. Nie wolno
budować planu z badanej historii ani z samej listy zaobserwowanych plików.

Observation powtarza plan i podaje niezależnie zaobserwowany cel, pełną
krotkę File, historię Entry w kolejności odczytu, dodatni kolejny numer
obserwacji i jawne wartości logiczne. visible oznacza kompletną widoczność,
column potwierdza dostępność pola sumy, empty_proven oznacza niezależny dowód
pustego celu, locked potwierdza wspólną blokadę. Brak dowodu zamyka ścieżkę.
Nieznana historia nie jest pustą krotką. Typy są ścisłe, także dla liczb
i flag. Kontrakt obejmuje zwykłe wartości danych, bez obiektów wykonujących kod.

Kluczem jest cały rdzeń bez rozszerzenia `.sql`, zgodny z `[0-9]{14}_[A-Za-z0-9_-]+`.
Pierwsze 14 cyfr musi oznaczać poprawny czas YYYYMMDDhhmmss. Sufiks może
zawierać kolejne podkreślenia, np. `a__b`. Czas rośnie ściśle, nawet przy różnych sufiksach.
Porównanie nie sortuje, nie skraca i nie normalizuje. Każdy plik, również
poza prefiksem, musi mieć zgodny klucz i SHA-256 dokładnych bajtów. Suma to
64 małe cyfry hex. Nie ma wyjątku dla NULL przed, na ani po 20261216130000.

## Decyzje

- inspect(plan, obs) zwraca R1. NEW wymaga pustej historii, dowodu pustki
  i required=0. Wynik FRESH nie inicjalizuje celu. UPGRADE wymaga niepustego
  zgodnego prefiksu co najmniej required i braku deklaracji pustki. Wynik to
  PREFIX dla k<N albo COMPLETE dla k=N. COMPLETE nie wymaga kolejnej pary.
  Każdy tryb poza NEW i UPGRADE daje STOP z przyczyną IDENTITY.
- compare(plan, first, second) zwraca R1 i R2. Po odmowie R1 drugi raport
  ma STOP/SKIPPED. R2 ponawia pełną kontrolę, wymaga blokady, większego
  numeru i równości wszystkich pozostałych danych poza flagą blokady.
  Nawet poprawne wydłużenie historii przed skutkiem oznacza RACE.
- reconcile(plan, first, second, later, effect) modeluje osobne ustalenie
  skutku jednej przerwanej pary z PREFIX. Wymaga poprawnych obu kontroli
  i późniejszego pełnego odczytu pod blokadą. effect dotyczy dokładnie
  następnej wersji na tym celu i pochodzi z niezależnej kontroli skutku.
  True wymaga k+1, False wymaga k bez zmiany. Rozjazd, utrata widoczności
  lub nieznany skutek dają STOP. Brak automatycznego wznowienia. Po potwierdzeniu
  braku obu skutków potrzebne są zgoda i nowe R1/R2. Inicjalizacja z NEW
  oraz przejście na nowy plan pozostają poza tym modelem.

Report zawiera etap, stan, powód, k/N, poprzedni i następny klucz według
manifestu, indeks błędu od zera i skróty M/H, gdy dostępne. Skróty obejmują
kolejno klucz i sumę każdego wpisu. Każde pole to bajt S, długość UTF-8
w ośmiu bajtach big-endian i dane UTF-8 (surrogatepass), albo bajt N dla
NULL. Całość jest skracana SHA-256. None oznacza brak ustalenia.
Przy STOP k opisuje tylko zgodną część, nawet k=N nie zezwala na skutek.
W razie braków historycznych potrzebne są niezależne archiwum, weryfikacja
schematu i decyzja OWNER. Bieżące pliki nie uprawniają do uzupełnienia sum.

## Odbiór przez COORD

Wyłącznie w izolacji COORD, z dwoma plikami Python tylko do odczytu i importem
migration_history. Punkt wejścia to unittest w test_migration_history.py.
Tabela CASES generuje test_ID dla A01–A15, A19–A23, A25, B01–B06 i C01–C10
oraz dodatkowych granic. Każdy wiersz określa R1, oczekiwany stan, powód,
k i opcjonalnie R2. Z/W/V zawsze 0/0/0, w tym jawne COMPLETE dla B06.
Pozostałe metody sprawdzają kolejne etapy. Końcowe oczekiwania są następujące.

| ID | Obserwacja i wynik | Z/W/V |
| --- | --- | --- |
| A16 | Przerwanie przed parą, STOP, potem PREFIX1 | 0/0/0 |
| A17 | Przerwanie po parze, STOP, potem PREFIX2 | 1/0/0 |
| A18 before_N | PREFIX2 z 3, odmowa mimo zgody | 1/1/0 |
| A18 no_consent | COMPLETE3, odmowa bez zgody | 1/1/0 |
| A18 failure | COMPLETE3 i zgoda, awaria atrapy, STOP przy k=3 | 1/1/1 |
| A24 | Utrata widoczności, STOP, później COMPLETE3, PREFIX2 albo STOP według dowodów | 0/0/0 |
| B07 | PREFIX1, para, odczyt COMPLETE2 i tylko sprawdzenie warunku | 1/1/0 |
| C11 | PREFIX2, para i odczyt COMPLETE3 | 1/0/0 |

Z liczy potwierdzone w próbie zatwierdzenia pary plik i wpis, W sprawdzenia
warunku Vault, V próby atrapy Vault. W A24 Z=0 nie ustala rzeczywistego
skutku. Późniejsze alternatywy nie powtarzają pary. Liczniki dotyczą wyłącznie
atrap w testach. Ślad wypisuje ID, UTC, wersję, tożsamość syntetyczną,
raporty, oczekiwania i liczniki. Nie potwierdza atomowości, praw, blokad,
działania usług ani gotowości do wydania. Wycofanie polega na pozostawieniu
odrębnej gałęzi poza zestawem.
