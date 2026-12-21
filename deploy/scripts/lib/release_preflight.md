# PRED-022 DEV • sprawdzenie zestawu przed przeglądem operatora

20.12.2026 • ADR-007 §§1, 3, 4 • dev/pred-022-offline
• baza `1aa6faaa8e921b767c18568ee4ca47cc7c8a5f20`.
Python 3.12 stdlib. Trzy pliki w deploy/scripts/lib obejmują ten opis,
release_preflight.py i test_release_preflight.py. Wycofanie przez pominięcie
wszystkich trzech. Brak integracji. Produkcja NO-GO.

## Interfejs syntetyczny

`release_preflight.evaluate(**case)` przyjmuje wyłącznie dane w pamięci.
Pełny przykład konstruuje `fixture()` w pliku testowym. Wymagane są zwykłe
wartości wbudowane, bez obiektów wykonujących kod, podmian w trakcie oceny
i odwołań cyklicznych. Zewnętrzny dostawca odpowiada za niezależność źródeł,
ich autentyczność i świeżość. Błąd pozyskania lub konstrukcji oznacza STOP.
Nie wolno uzupełniać braków z badanej paczki ani kopiować obserwacji jako wzorca.

1. `intent` to niezależny wzorzec operatora, `result` to projekcja pól
   Result v1 z 021 do zwykłych słowników, również dla Intent i Package.
   Zachować wszystkie klucze i typy bez konwersji. Wymagane są dokładnie
   int 1, ELIGIBLE_FOR_PREFLIGHT, OPERATOR_MATCH, ta sama próba i pełne
   wiązanie. Wzorzec sprawdza także rolę release_operator, operatora, zgodę,
   operację, różne ID wersji, cel i trzy niezerowe sumy hex. Bez importu 021.
   Oddzielne bieżące `evidence` musi odpowiadać EVIDENCE w module.
   `now` i obie granice są dokładnymi datetime z UTC i fold=0.
   Obowiązuje valid_from ≤ now < valid_until. Każda ocena wymaga ponownego
   dostarczenia aktualnych danych. Sam wynik nie potwierdza jednorazowości.
2. `local` mapuje fikcyjne nazwy na bool śledzenia, `incoming` jest niepustą
   listą unikalnych nazw. Konflikt lub jakikolwiek lokalny materiał zatrzymuje
   ocenę. Bez odczytu checkoutu.
3. `raw` to bytes. SHA-256 całego wejścia pochodzi z niezależnego Package.
   Dekoder tych samych bajtów przyjmuje UTF-8 bez BOM, pojedynczy JSON,
   unikalne klucze po dekodowaniu i tylko liczby całkowite bez znaku.
   Po kontroli typu, SHA-256 i ścisłym odczycie UTF-8 dekoder sprawdza
   głębokość przed pełnym parsowaniem. Profil DEV v1 dopuszcza do 8
   jednocześnie otwartych obiektów i tablic. Kontener główny ma poziom 1.
   Skaner pomija nawiasy w napisach, uwzględniając cytowanie i sekwencje
   ucieczki. Otwarcie dziewiątego kontenera w głąb kończy ocenę wynikiem
   `STOP / JSON / ENCODING / manifest`. Limit rekurencji procesu pozostaje
   bez zmian. W obrębie limitu duplikat klucza daje `JSON/DUPLICATE`,
   a błędny zestaw pól głównych poprawnego JSON daje `MANIFEST/FIELDS`.
   `expected` jest zatwierdzonym pełnym dokumentem. Schemat v1 wymaga
   linux/amd64, pierwszej próby CI, pochodzenia, przebiegu, narzędzi,
   testów, celu, rewizji, drzewa, operacji, próby, projektu, profilu, sieci,
   wymaganego prefiksu i uporządkowanego spisu migracji.
   Obie wersje mają zamknięte mapy IMAGES, DEPENDENCIES, SCRIPTS i WWW.
   Identyfikator stanowi klucz, powtórzenie blokuje dekoder. Wartości są
   syntetycznymi SHA-256 zawartości, także dla siedmiu parametrów publicznych,
   proxy, assetów i Compose. Wymagane build=false. Zakres www może zmieniać
   obraz WWW, parametry i assety. Zakres api może zmieniać API, obrazy
   workerów i skrypty. Reszta musi być odziedziczona bez zmian. Zakres full
   sprawdza cały zestaw. Profil DEV nie odkrywa usług ani nie czyta Compose.
4. `inventory` to osobna mapa zatwierdzonych zasobów. `before` i `after`
   są dwiema pełnymi obserwacjami efektywnej konfiguracji po override.
   Każda musi być identyczna ze wzorcem, w tym staged i retained z pełnymi
   zestawami. Wymagane są wyłączność, znany skutek, czyste źródło, dostępny
   poprzednik i dowód odtworzenia. Każde urządzenie ma własne dodatnie
   free, peak i reserve w tych samych jednostkach. Wymagane free ≥ peak + reserve.
   DATA_ROOT względne liczymy od /lab/deploy, opcjonalnie usuwając początkowe
   ./, a absolutne zachowujemy. Dozwolone poddrzewa to /lab/deploy i /lab/data,
   z niepustymi segmentami o składni ID v1. Wszystkie sześć ról korzysta z tego
   samego wyniku. Kod RO jest oddzielony w /lab/bundle. Każdy wpis potwierdza
   obecność, brak linków w całej ścieżce, dostęp i montowanie. Kontroli podlegają
   usługa, źródło, cel, tryb, właściciel, prawa, urządzenie, montowanie i obiekt.
   Wspólne źródła zachowują tożsamość również przy różnicy RO/RW.
5. `plan`, `r1`, `r2` używają Plan i Observation z niezmienionego
   migration_history 023-dev.1. Plan niezależny od obserwacji wiąże
   target, revision=sha, tree, required i wszystkie Entry z manifestem.
   Skrót listy 023 jest odrębny od SHA-256 raw. Tylko UPGRADE dla istniejącej
   historii, obie obserwacje pod blokadą. compare sprawdza pliki, wpisy,
   kolejność, kompletność odczytu i stabilność. PREFIX przekazuje ogon do
   przeglądu. COMPLETE oznacza brak ogona. NEW lub pominięta kontrola blokują ocenę.
6. Przy UPGRADE `prior` jest pominięte albo None. RECOVER i ROLLBACK pozostają
   operacjami operatora i wymagają full, COMPLETE oraz odrębnej ważnej zgody.
   Niezależne `prior` zawiera ID poprzedniej zgody i próby, cel, active,
   previous, dokładne obrazy poprzednika, dowód compatible=True i pełną
   zachowaną historię applied. Nie wolno skracać planu do historii starego obrazu.

Wynik Verdict podaje pierwszą odmowę STOP z etapem, przyczyną, polem i plan=None.
READY_FOR_OPERATOR_REVIEW przekazuje zamrożony Review z operacją, zgodą,
próbą, bajtami manifestu, kopią mapy jako JSON, wyborem current lub predecessor,
stanem, historią i ogonem. Nie przyznaje uprawnień, nie zajmuje blokady, nie
uruchamia odzyskiwania. Brak zegara, trwałego rejestru, SQL i operacji na hoście.

## Odbiór wyłącznie przez COORD

Dwa niezależne przebiegi offline w izolacji COORD z modułami tylko do odczytu
i osobnymi kontrolami granicznymi. Polecenie w izolacji z katalogu modułów
to `python3 -B -m unittest -v test_release_preflight`.
Każdy wiersz wskazuje metodę Preflight.test_Axx_ z podanym sufiksem.
verify porównuje cały Verdict, również bajty planu, oraz wejścia z kopią.
Ślad zawiera metodę, wariant, oczekiwanie, wynik, zgodność i liczniki
(plan atrapy, zużycie zgody w atrapie, realne zużycie, realny skutek).
Odmowa wymaga 0/0/0/0, gotowość 1/0/0/0. Ostatnie trzy zera wynikają
z konstrukcji. Nie stanowią pomiaru infrastruktury.

| ID | Sufiks | Oczekiwanie |
| --- | --- | --- |
| A01 | paths | 19/10/8, SOURCE CONFLICT, bez zmian |
| A02 | sha | MANIFEST MISMATCH sha |
| A03 | tree | MANIFEST MISMATCH tree |
| A04 | digest | MANIFEST MISMATCH current.images.api |
| A05 | sql | MANIFEST MISMATCH sql[1].digest |
| A06 | platform | MANIFEST MISMATCH platform |
| A07 | volume | MAP2 MISMATCH mounts.595.device |
| A08 | project | MANIFEST MISMATCH project |
| A09 | www | MANIFEST MISMATCH current.www.url |
| A10 | previous | MANIFEST MISMATCH previous |
| A11 | origin | MANIFEST MISMATCH origin |
| A12 | authorized | POLICY MISMATCH decision dla STOP i VERIFY_ONLY |
| A13 | locked | POLICY MISMATCH exclusive dla wszystkich zakresów |
| A14 | unsafe | RESOURCE PATH data_root |
| A15 | matching | pełny plan D, oba korzenie, full/www/api, osobny PREFIX |
| A16 | exclusive_return | C → B, odmowa used, nowa zgoda, historia bez zmian |

Dodatkowe metody obejmują pola i typy 021, granice czasu, bajty, spisy,
dziedziczenie, zasoby i przestrzeń, R1/R2 oraz odmowy powrotu.
Osobne metody raportują 2 duplikaty i 4 błędne kształty z pierwotnych
530 porównań. R2 dodaje 19 porównań obejmujących obiekty, tablice i układy
mieszane na poziomach 7, 8, 9 i 3000, cztery próby z napisami, pierwszeństwo
kontroli sumy przed głębokością i głębokości przed obsługą duplikatu
oraz poprawny pełny manifest.

## Mapa 65 odniesień z DOoKI3Hg0afw

C oznacza compose.yaml, R oznacza compose.restore-drill.yaml, liczba wskazuje
wiersz modelu A. 9 kontekstów i 9 Dockerfile są wyłącznie odniesieniami
budowania. Z 47 bindów 29 stanowi zamkniętą mapę MOUNTS i niezależną tabelę
BINDINGS testów. Pozostałe 18 należy wyłącznie do odrębnej strefy restore-drill.
Ich dodanie do mapy wydania oznacza STOP. Zapisy źródłowe są tekstem modelu.

| ID | Usługa | Rodzaj | Odniesienie | Zastosowanie |
| --- | --- | --- | --- | --- |
| R13 | restore-drill-db | bind | `./supabase/db/realtime.sql:/docker-entrypoint-initdb.d/migrations/99-realtime.sql:ro` | próba RO |
| R14 | restore-drill-db | bind | `./supabase/db/webhooks.sql:/docker-entrypoint-initdb.d/init-scripts/98-webhooks.sql:ro` | próba RO |
| R15 | restore-drill-db | bind | `./supabase/db/roles.sql:/docker-entrypoint-initdb.d/init-scripts/99-roles.sql:ro` | próba RO |
| R16 | restore-drill-db | bind | `./supabase/db/jwt.sql:/docker-entrypoint-initdb.d/init-scripts/99-jwt.sql:ro` | próba RO |
| R17 | restore-drill-db | bind | `./supabase/db/_supabase.sql:/docker-entrypoint-initdb.d/migrations/97-_supabase.sql:ro` | próba RO |
| R18 | restore-drill-db | bind | `./supabase/db/logs.sql:/docker-entrypoint-initdb.d/migrations/99-logs.sql:ro` | próba RO |
| R97 | restore-drill-fetcher | bind | `./scripts/restore-drill-fetcher.sh:/app/deploy/scripts/restore-drill-fetcher.sh:ro` | próba RO |
| R98 | restore-drill-fetcher | bind | `./scripts/lib/restore-drill-guards.sh:/app/deploy/scripts/lib/restore-drill-guards.sh:ro` | próba RO |
| R99 | restore-drill-fetcher | bind | `./scripts/s3-backup-sync.mjs:/app/deploy/scripts/s3-backup-sync.mjs:ro` | próba RO |
| R132 | restore-drill-runner | bind | `./scripts/restore-drill-runner.sh:/app/deploy/scripts/restore-drill-runner.sh:ro` | próba RO |
| R133 | restore-drill-runner | bind | `./scripts/lib/pg-restore-diagnostic-parser.mjs:/app/deploy/scripts/lib/pg-restore-diagnostic-parser.mjs:ro` | próba RO |
| R134 | restore-drill-runner | bind | `./scripts/lib/restore-drill-verify-diagnostic-parser.mjs:/app/deploy/scripts/lib/restore-drill-verify-diagnostic-parser.mjs:ro` | próba RO |
| R135 | restore-drill-runner | bind | `./scripts/lib/restore-drill-technical-acl-diagnostic-parser.mjs:/app/deploy/scripts/lib/restore-drill-technical-acl-diagnostic-parser.mjs:ro` | próba RO |
| R136 | restore-drill-runner | bind | `./scripts/lib/restore-drill-toc-filter.mjs:/app/deploy/scripts/lib/restore-drill-toc-filter.mjs:ro` | próba RO |
| R137 | restore-drill-runner | bind | `./scripts/lib/restore-drill-bootstrap.sql:/app/deploy/scripts/lib/restore-drill-bootstrap.sql:ro` | próba RO |
| R138 | restore-drill-runner | bind | `./scripts/lib/restore-drill-technical-acl.sql:/app/deploy/scripts/lib/restore-drill-technical-acl.sql:ro` | próba RO |
| R139 | restore-drill-runner | bind | `./scripts/lib/restore-drill-technical-acl-verify.sql:/app/deploy/scripts/lib/restore-drill-technical-acl-verify.sql:ro` | próba RO |
| R140 | restore-drill-runner | bind | `./scripts/lib/restore-drill-verify.sql:/app/deploy/scripts/lib/restore-drill-verify.sql:ro` | próba RO |
| C7 | admincore-web | context | `..` | tylko budowanie |
| C8 | admincore-web | dockerfile | `Dockerfile.web` | tylko budowanie |
| C44 | admincore-api | context | `..` | tylko budowanie |
| C45 | admincore-api | dockerfile | `Dockerfile.api` | tylko budowanie |
| C85 | admincore-api | bind | `${DATA_ROOT:-./volumes}/runtime:/app/.runtime` | dane |
| C86 | admincore-api | bind | `${DATA_ROOT:-./volumes}/runtime-config:/app/runtime-config` | dane |
| C87 | admincore-api | bind | `${DATA_ROOT:-./volumes}/backups:/app/backups` | dane |
| C88 | admincore-api | bind | `${DATA_ROOT:-./volumes}/logs/api:/app/logs` | dane |
| C110 | backup-health-init | context | `..` | tylko budowanie |
| C111 | backup-health-init | dockerfile | `Dockerfile.api` | tylko budowanie |
| C128 | backup-health-init | bind | `./scripts/lib/backup-health.sh:/app/deploy/scripts/lib/backup-health.sh:ro` | pakiet RO |
| C129 | backup-health-init | bind | `${DATA_ROOT:-./volumes}/backup-health:/app/ops-logs` | dane |
| C135 | backup-nightly | context | `..` | tylko budowanie |
| C136 | backup-nightly | dockerfile | `Dockerfile.api` | tylko budowanie |
| C177 | backup-nightly | bind | `./scripts:/app/deploy/scripts:ro` | pakiet RO |
| C178 | backup-nightly | bind | `${DATA_ROOT:-./volumes}/backups:/app/backups:ro` | dane |
| C179 | backup-nightly | bind | `${DATA_ROOT:-./volumes}/backup-health:/app/ops-logs` | dane |
| C187 | draws-sync-nightly | context | `..` | tylko budowanie |
| C188 | draws-sync-nightly | dockerfile | `Dockerfile.api` | tylko budowanie |
| C223 | draws-sync-nightly | bind | `./scripts:/app/deploy/scripts:ro` | pakiet RO |
| C231 | draws-sync-day | context | `..` | tylko budowanie |
| C232 | draws-sync-day | dockerfile | `Dockerfile.api` | tylko budowanie |
| C264 | draws-sync-day | bind | `./scripts:/app/deploy/scripts:ro` | pakiet RO |
| C272 | draws-sync-eve | context | `..` | tylko budowanie |
| C273 | draws-sync-eve | dockerfile | `Dockerfile.api` | tylko budowanie |
| C305 | draws-sync-eve | bind | `./scripts:/app/deploy/scripts:ro` | pakiet RO |
| C313 | draws-sync-fast | context | `..` | tylko budowanie |
| C314 | draws-sync-fast | dockerfile | `Dockerfile.api` | tylko budowanie |
| C346 | draws-sync-fast | bind | `./scripts:/app/deploy/scripts:ro` | pakiet RO |
| C372 | kong | bind | `./supabase/api/kong.yml:/home/kong/temp.yml:ro` | pakiet RO |
| C373 | kong | bind | `./supabase/api/kong-entrypoint.sh:/home/kong/kong-entrypoint.sh:ro` | pakiet RO |
| C540 | storage | bind | `${DATA_ROOT:-./volumes}/storage:/var/lib/storage` | dane |
| C554 | imgproxy | bind | `${DATA_ROOT:-./volumes}/storage:/var/lib/storage` | dane |
| C566 | functions | context | `..` | tylko budowanie |
| C567 | functions | dockerfile | `Dockerfile.functions` | tylko budowanie |
| C589 | db | bind | `./supabase/db/realtime.sql:/docker-entrypoint-initdb.d/migrations/99-realtime.sql:ro` | pakiet RO |
| C590 | db | bind | `./supabase/db/webhooks.sql:/docker-entrypoint-initdb.d/init-scripts/98-webhooks.sql:ro` | pakiet RO |
| C591 | db | bind | `./supabase/db/roles.sql:/docker-entrypoint-initdb.d/init-scripts/99-roles.sql:ro` | pakiet RO |
| C592 | db | bind | `./supabase/db/jwt.sql:/docker-entrypoint-initdb.d/init-scripts/99-jwt.sql:ro` | pakiet RO |
| C593 | db | bind | `./supabase/db/_supabase.sql:/docker-entrypoint-initdb.d/migrations/97-_supabase.sql:ro` | pakiet RO |
| C594 | db | bind | `./supabase/db/logs.sql:/docker-entrypoint-initdb.d/migrations/99-logs.sql:ro` | pakiet RO |
| C595 | db | bind | `${DATA_ROOT:-./volumes}/postgres:/var/lib/postgresql/data` | dane |
| C596 | db | bind | `${DATA_ROOT:-./volumes}/pgsodium/pgsodium_root.key:/etc/postgresql-custom/pgsodium_root.key:ro` | dane |
| C597 | db | bind | `${DATA_ROOT:-./volumes}/certs/server.crt:/etc/postgresql-certs/server.crt:ro` | dane |
| C598 | db | bind | `${DATA_ROOT:-./volumes}/certs/server.key:/etc/postgresql-certs/server.key:ro` | dane |
| C729 | studio | bind | `${DATA_ROOT:-./volumes}/snippets:/app/snippets` | dane |
| C730 | studio | bind | `../supabase/functions:/app/edge-functions:ro` | pakiet RO |
