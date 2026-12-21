# PRED-021 DEV · kontrakt v1 dla PRED-022

20.12.2026 · ADR-007 §§1, 2, 4 · Python 3.12, tylko biblioteka standardowa.
Baza 1aa6faaa8e921b767c18568ee4ca47cc7c8a5f20, gałąź dev/pred-021-offline.
Pliki w deploy/scripts/lib to release_policy.py, test_release_policy.py i ten dokument.
Wycofanie polega na pozostawieniu ich poza zestawem. Produkcja NO-GO.

## Ocena

Obie funkcje działają wyłącznie na przekazanych rekordach. Wszystkie rekordy są
zamrożonymi dataclasses ze slots. Wymagane są dokładne typy i wszystkie pola.
Brak całego wejścia można reprezentować przez None. Niekompletnego rekordu
nie da się skonstruować. Odbiorca musi odmówić również przy błędzie konstrukcji.
Funkcja zwraca przyczynę pierwszej odmowy.

- evaluate_ci(event) dopuszcza tylko VERIFY_ONLY lub STOP. Dla pull_request
  origin to own, fork albo bot. Wymagane są trzy różne SHA head, base i merge.
  Oceniany sha to merge, branch oznacza gałąź bazową. Dla push cztery pola
  origin, head, base, merge mają wartość None. Przyjęty podzbiór gałęzi w obu
  przypadkach to main, master lub pełne dopasowanie
  `ops/predikta-[A-Za-z0-9][A-Za-z0-9_-]{0,127}`. run_attempt to int równy 1.
  queued, legacy_deploy, operator_marker, secrets i production muszą być False.
- evaluate_operator(request, approval, manifest, evidence, now) wymaga
  niezależnych źródeł żądania i zgody (dwa Intent) oraz opisu zestawu (Package).
  Porównuje wszystkie pola. Tożsamość zgłaszającego przekazuje zaufane źródło.
  Evidence wymaga state równego UNUSED, cut_off, fresh i exclusive równych True
  oraz revoked i used równych False. Stan w toku lub nieznany po przerwaniu
  blokuje ponowienie. Czas now dostarcza wywołujący.
- W obu kanałach private_staging musi być False, a trusted_cache, tools_verified
  i tests_complete muszą być True. Wszystkie flagi mają dokładny typ bool.
  trusted_cache oznacza potwierdzony brak użycia niezaufanego cache.

## Dokładny wynik w pamięci

Dla 022 obowiązuje następująca struktura pól. Własne dane testowe 022 mają
odwzorować ją bez importu implementacji 021. Brak lub nadmiar pól, konwersja
typów, nieznana wersja i każda niezgodność oznaczają STOP.

| Pole Result | Warunek konieczny do rozpoczęcia kontroli 022 |
| --- | --- |
| version | int równy 1, bool niedopuszczalny |
| decision | str równy ELIGIBLE_FOR_PREFLIGHT |
| reason | str równy OPERATOR_MATCH |
| attempt | str, ID próby identyczne z binding.attempt i niezależnym wzorcem |
| binding | pełny Intent poniżej |

| Pole Intent | Typ i znaczenie |
| --- | --- |
| approval_id | str, ID osobnej zgody na tę operację |
| operator | str, ID operatora |
| role | str równy release_operator |
| attempt | str, ID próby |
| operation | str, jedno z UPGRADE, RECOVER, ROLLBACK |
| package | Package poniżej |
| valid_from | datetime, początek włącznie |
| valid_until | datetime, koniec wyłącznie |

| Pole Package | Typ i znaczenie |
| --- | --- |
| target | str, ID celu |
| active | str, ID wersji aktywnej |
| previous | str, ID poprzednika różne od active |
| sha | str, 40 znaków hex, commit |
| tree | str, 40 znaków hex, drzewo |
| manifest_sha256 | str, 64 znaki hex, SHA-256 surowych bajtów manifestu |

ID mają pełne dopasowanie `[A-Za-z0-9][A-Za-z0-9._-]{0,127}`. Hex dopuszcza
wyłącznie 0–9 i a–f, bez prefiksu i bez wartości złożonej z samych zer.
Każdy czas to dokładnie datetime z tzinfo identycznym z datetime.UTC i fold=0.
Wymagane valid_from <= now < valid_until. Bez normalizacji tekstu i czasów.

Przykład dodatni odpowiada A08. Result(1, "ELIGIBLE_FOR_PREFLIGHT",
"OPERATOR_MATCH", "try1", binding) ma binding równy
Intent("grant", "alice", "release_operator", "try1", "UPGRADE", package,
START, END). START to 2030-01-01 00:00 UTC, END to 01:00 UTC tego dnia,
now to 00:05 UTC. Package("lab", "v2", "v1", "a"*40, "b"*40, "c"*64)
zawiera fikcyjny skrót. W dodatnim przykładzie 022 należy zbudować nowy
spójny wzorzec z właściwym skrótem swoich bajtów.

VERIFY_ONLY ma reason ISOLATED_CI i binding równy CIEvent. STOP ma kod
odmowy, binding=None i poprawne ID próby albo None, jeśli nie można go ustalić.
Oba wyniki zawsze blokują 022. Wynik dodatni wymaga niezależnego porównania
każdego pola z wzorcem i zestawem. Zmiana któregokolwiek pola unieważnia
wynik, również przy niezmienionym skrócie i innym celu. Przy utracie świeżości,
zmianie dowodów lub wygaśnięciu trzeba zatrzymać próbę. Przed końcową decyzją
wymagane są ponowna ocena aktualnych danych i zgodność z wynikiem wstępnym.
Powrót i odzyskiwanie wymagają własnej zgody. 022 osobno sprawdza bajty,
zasoby i historię. Sam wynik 021 nie uwierzytelnia źródła ani nie rezerwuje zgody.

## Odbiór wyłącznie przez COORD

Dwa niezależne przebiegi offline w izolacji COORD z dwoma plikami Python
tylko do odczytu, bez sieci, oraz osobne kontrole graniczne COORD.
Polecenie w izolacji z katalogu modułów to `python3 -B -m unittest -v test_release_policy`.
Każdy wiersz wskazuje metodę test_Axx_ z podanym sufiksem. Asercje porównują
decyzję, powód i przyrosty liczników z oczekiwaniem. Ślady pomijają dane wejściowe.

| ID | Sufiks | Oczekiwanie |
| --- | --- | --- |
| A01 | PR | VERIFY_ONLY dla own, fork, bot |
| A02 | push_main | VERIFY_ONLY |
| A03 | push_master | VERIFY_ONLY |
| A04 | push_ops | VERIFY_ONLY |
| A05 | retry | STOP RETRY |
| A06 | queue | STOP QUEUE |
| A07 | other | STOP UNKNOWN_EVENT |
| A08 | manual | ELIGIBLE_FOR_PREFLIGHT, po kontroli MOCK_GRANTED FIRST |
| A09 | role | STOP ROLE |
| A10 | valid | STOP OUTSIDE_WINDOW mikrosekundę przed początkiem, wewnątrz ELIGIBLE_FOR_PREFLIGHT |
| A11 | used | STOP USED |
| A12 | sha | STOP MANIFEST_MISMATCH |
| A13 | pack | STOP MANIFEST_MISMATCH lub INVALID_MANIFEST przy braku |
| A14 | lock | STOP NO_EXCLUSIVITY |
| A15 | cut | STOP NO_CUTOFF |
| A16 | private | STOP PRIVATE_STAGING |
| A17 | PR_private | STOP PRIVATE_STAGING |

Dodatkowe metody obejmują granice CI i UTC, cofnięcie, przerwanie,
pojedyncze różnice tożsamości, typy, niezmienność, ponowienie i rywalizację.
Każda ocena wstępna i każda odmowa mają zerowe przyrosty. Atrapa po dodatniej
ponownej ocenie oraz potwierdzeniu kontroli modeluje atomowy wybór przez jedno
setdefault na ID zgody. Dwa zgłoszenia tej samej próby mogą wstępnie przejść.
W każdym porządku AB i BA pierwszy otrzymuje jedno symulowane zużycie i jeden
symulowany skutek, drugi STOP CLAIMED bez przyrostów. Liczniki rzeczywiste
są stale zerowe z konstrukcji. To model sekwencyjny bez zegara, blokady
i trwałego rejestru. Nie bada wyścigu na runnerze ani faktycznego odcięcia
starej ścieżki. Workflow i mechanizm wydania pozostają poza zakresem.
