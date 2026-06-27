# Draws Full OpenAPI Design

## Zakres

Ta specyfikacja definiuje docelowy kierunek rozbudowy `draws` tak, aby modul Predikty objal caly publiczny LOTTO OpenAPI, ale wdrozenie bylo realizowane etapami.

Obejmuje:

- 10 gier liczbowych z OpenAPI,
- wyniki, stopnie wygranych, kumulacje, nastepne losowania i najwieksze wygrane,
- katalogi danych dla zdrapek, gierek i Ekspres Losow,
- punkty LOTTO i oddzialy Totalizatora jako katalog lokalizacji,
- warstwe `Analytics Lab` dla statystyk premium i analiz edukacyjnych,
- sync, import, retry, deduplikacje i logi jobow,
- UX i podzial user/admin zgodnie z juz zaakceptowanym `draws-admin-split-design`.

Nie obejmuje:

- obietnic skutecznosci, typowania wygranych albo komunikacji sugerujacej przewage predykcyjna,
- zmian brandowych lub identyfikacji wizualnej operatorow,
- kopiowania draftu `lotto/app` 1:1,
- implementacji kodu w tej samej iteracji co specyfikacja.

## Kontekst

Predikta ma juz solidny fundament `draws`: gry, wyniki, statystyki, generator, dziennik, import, sync i AI explanations. Benchmark z `lotto-wisely-crafted.lovable.app` pokazal, ze produktowa przewaga lezy nie tylko w podstawowych wynikach, ale w szerokiej analityce, historii kumulacji, dzienniku kosztow i rozbudowanym dashboardzie.

Koncowe zrodla prawdy dla tej specyfikacji sa:

- `developers.lotto.pl` jako oficjalne OpenAPI,
- `LEGAL_COMPLIANCE.md` jako twarde ograniczenia copy i compliance,
- `DB_SCHEMA.md` i `DOMAIN_MODEL.md` jako model Predikty,
- dodatkowa baza wiedzy z Drive jako material analityczny i inspiracja do warstwy statystyk, ale nie zrodlo kontraktow technicznych.

## Decyzja

Przyjmujemy model 3-warstwowy:

1. **Core losowan liczbowych** - rdzen Predikty dla 10 gier, wynikow i wygranych.
2. **Katalogi danych publicznych** - zdrapki, gierki, Ekspres Losy, lokalizacje.
3. **Analytics Lab** - statystyki premium, Monte Carlo, kombinatoryka, testy losowosci i AI edukacyjne.

Warstwa numer 1 jest priorytetem implementacji. Warstwy 2 i 3 sa zaprojektowane teraz, ale wdrazane etapami, tak aby nie rozbic modelu danych ani compliance.

## Relacja do juz zaakceptowanego splitu admin/user

Ta specyfikacja nie zmienia wczesniej zaakceptowanego podzialu:

- `/draws/*` pozostaje obszarem user-facing,
- `/admin/draws/*` pozostaje obszarem operacyjnym,
- import, sync i przeliczanie danych pozostaja backendowo kontrolowane,
- permissiony `draws.*` dalej chronia operacje krytyczne.

## Architektura

### 1. Core gier liczbowych

Docelowy katalog gier obejmuje:

- `Lotto`,
- `Lotto Plus`,
- `Eurojackpot`,
- `Mini Lotto`,
- `Multi Multi`,
- `Ekstra Pensja`,
- `Ekstra Premia`,
- `Kaskada`,
- `Keno`,
- `Szybkie 600`.

Kazda gra ma:

- neutralny klucz techniczny,
- nazwe widoczna w UI jako referencyjna etykieta informacyjna,
- konfiguracje zakresu liczb i liczby liczb specjalnych,
- harmonogram losowan,
- mapowanie na `gameType` OpenAPI,
- status aktywnosci.

### 2. Katalogi danych publicznych

Zdrapki, gierki i Ekspres Losy nie sa klasycznymi wynikami losowan i nie trafiaja do `draw_results`.

Zamiast tego dostaja odrebny katalog danych:

- wspolne wpisy katalogowe z typem obiektu,
- szczegoly pobierane z OpenAPI,
- lista nagrod / kwot / statusow / dat,
- read-only prezentacja bez generatora i bez CTA zakupowego.

### 3. Lokalizacje

Punkty LOTTO i oddzialy sa osobna warstwa informacyjna.

Prezentacja:

- wyszukiwarka,
- filtr miasta lub typu lokalizacji,
- lista + mapa,
- dane kontaktowe i godziny otwarcia,
- brak jezyka promujacego zakup kuponu.

### 4. Analytics Lab

Analytics Lab to warstwa, ktora robi produktowe wrazenie, ale pozostaje edukacyjna.

Zawiera:

- klasyczna statystyke,
- rolling windows,
- analizę par i trojek,
- testy losowosci,
- Monte Carlo,
- wheeling / covering designs,
- porownanie strategii w `Moje gry`,
- AI explanations dla trendow i wynikow.

## Model danych

Istniejace tabele zostaja baza dla rdzenia:

- `draw_games`,
- `draw_game_schedules`,
- `draw_results`,
- `draw_result_tiers`,
- `draw_stats_snapshots`,
- `generated_sets`,
- `user_draw_journal`,
- `user_draw_favorites`,
- `user_draw_transactions`,
- `draw_imports`,
- `draw_sync_jobs`,
- `draw_ai_explanations`.

Dodatkowo spec przewiduje nowe zbiory danych dla:

- metadanych gry i jackpotow,
- historycznych kumulacji,
- najwiekszych wygranych,
- katalogow publicznych (zdrapki, gierki, Ekspres Losy),
- lokalizacji publicznych (punkty i oddzialy).

### Zasada modelowania

- rdzen liczb losowanych pozostaje w `draw_results`,
- dane katalogowe i lokalizacyjne sa osobne,
- surowe payloady OpenAPI sa przechowywane, ale UI czyta normalizowane pola,
- wszystko ma neutralne techniczne nazwy,
- sekrety i klucze API nigdy nie trafiaja do klienta.

## API

### Core liczbowy

Nowe lub rozszerzone operacje API:

- `GET /api/draws/games`
- `GET /api/draws/games/:id`
- `GET /api/draws/results`
- `GET /api/draws/results/:id/tiers`
- `GET /api/draws/statistics`
- `GET /api/draws/jackpots`
- `GET /api/draws/highest-wins`
- `POST /api/draws/sync-current`
- `POST /api/draws/sync-history`
- `POST /api/draws/sync-prizes`
- `POST /api/draws/sync-jackpots`
- `POST /api/draws/sync-highest-wins`

### Katalogi publiczne

- `GET /api/draws/catalog?type=scratch|little_game|instant_ticket`
- `GET /api/draws/catalog/:id`
- `POST /api/draws/catalog/sync`
- `POST /api/draws/catalog/sync/:type`

### Lokalizacje

- `GET /api/draws/locations`
- `GET /api/draws/departments`
- `POST /api/draws/locations/sync`
- `POST /api/draws/departments/sync`

### Analytics Lab

- `GET /api/draws/analytics/summary`
- `GET /api/draws/analytics/frequencies`
- `GET /api/draws/analytics/pairs`
- `GET /api/draws/analytics/triples`
- `GET /api/draws/analytics/randomness-tests`
- `POST /api/draws/analytics/monte-carlo`
- `POST /api/draws/analytics/wheel`

Wszystkie operacje mutacyjne pozostaja backendowe i chronione permissionami `draws.*` oraz istniejacymi guardami AI.

## UX i nawigacja

### User-facing

W user area `draws` pokazujemy:

- Dashboard,
- Gry,
- Historia,
- Statystyki,
- Generator,
- Moje liczby,
- Moje gry,
- Wygrane,
- AI,
- Katalog,
- Lokalizacje.

### Admin-facing

W admin area pokazujemy:

- sync,
- import,
- ustawienia,
- data quality / logi,
- operacje przeliczeniowe.

### Szczegoly gry

Zakladki:

- Przeglad,
- Historia,
- Wygrane,
- Statystyki,
- Generator,
- AI.

### Compliance shell

Kazdy ekran z nazwami gier lub katalogami ma:

- klauzule braku powiazania,
- 18+ gate tam, gdzie to wymagane,
- disclaimer przy generatorze i AI,
- brak logo operatorow,
- brak jezyka obiecujacego wyniki.

## Synchronizacja i jakosc danych

Sync jest rozdzielony wedlug typow danych:

- wyniki,
- wygrane,
- kumulacje,
- najwieksze wygrane,
- katalogi,
- lokalizacje.

Kazdy job zapisuje:

- typ joba,
- zakres lub kategorie,
- liczniki created/updated/skipped,
- logi bledow,
- czas start/finish,
- zrodlo i endpoint.

### Retry i rate limit

- retry dla `429` jest obowiazkowy dla wszystkich endpointow OpenAPI,
- sync historyczny ma batch size i delay,
- job moze byc przerwany po limicie bledow,
- `404` dla zakresu danych jest traktowane jako brak danych, nie awaria.

### Deduplikacja

Identyfikacja duplikatow zalezy od typu danych:

- wyniki: `game_id + draw_system_id`,
- wygrane: `draw_result_id + tier_code`,
- kumulacje: `game_id + draw_date + source_ref`,
- katalogi: `external_id + catalog_type`,
- lokalizacje: `external_id` albo stabilny hash z danych tekstowych.

## Analytics Lab

Analytics Lab ma byc mocna, ale uczciwa.

### Statystyki premium

- czestotliwosc liczb,
- hot/cold,
- overdue,
- najdluzsze przerwy,
- suma liczb,
- parzyste/nieparzyste,
- niskie/wysokie,
- rolling windows,
- porownanie zakresow dat.

### Analizy kombinatoryczne

- pary,
- trojki,
- macierz wspolwystepowania,
- podobienstwo zestawu do historii,
- wzory wizualne,
- analiza popularnosci kombinacji przez liczbe zwyciezcow.

### Testy losowosci

- chi-kwadrat,
- runs test,
- autokorelacja,
- Ljung-Box,
- entropia,
- eksperymenty z danymi zewnetrznymi.

### Monte Carlo i wheeling

- symulacja strategii,
- porownanie ROI,
- systemy pokrycia,
- budzet i liczba kuponow,
- jawny disclaimer, ze to nie poprawia EV w dlugim okresie.

### AI explanations

AI dostaje tylko edukacyjny kontekst i zwraca:

- interpretacje statystyki,
- wyjasnienie trendow,
- opis ograniczen danych,
- brak obietnic skutecznosci.

## Bezpieczenstwo i compliance

- `LOTTO_API_KEY` tylko backendowo,
- sekrety nie wracaja do UI,
- import, sync i AI przechodza przez trusted backend paths,
- user data jest owner-scoped,
- systemowe tabele nie sa mutowane z klienta,
- audit obejmuje sync, import, AI i operacje administracyjne,
- copy nie moze sugerowac przewagi predykcyjnej.

## Etapy implementacji

### Etap 1 - rdzen gier liczbowych

- 10 gier,
- wyniki,
- wygrane,
- kumulacje,
- nastepne losowania,
- statystyki podstawowe.

### Etap 2 - operacje i UX premium

- dashboard,
- widoki gry,
- moje gry,
- generator,
- sync i import,
- data quality.

### Etap 3 - katalogi i lokalizacje

- zdrapki,
- gierki,
- Ekspres Losy,
- punkty LOTTO,
- oddzialy.

### Etap 4 - Analytics Lab

- testy losowosci,
- Monte Carlo,
- wheeling,
- AI analytics.

## Kryteria sukcesu

- wszystkie 10 gier liczbowych sa widoczne i synchronizowane,
- dashboard pokazuje wiecej wartosci niz benchmark bez naruszania compliance,
- katalogi publiczne sa read-only i neutralne,
- Analytics Lab daje uzytkownikowi realna wartosc edukacyjna,
- admin ma bezpieczne narzedzia operacyjne,
- brak sekretow, brak obietnic wygranej, brak operator branding.

## Otwarta kwestia implementacyjna

Szczegolowe nazwy nowych tabel katalogowych i analitycznych powinny zostac doprecyzowane w planie implementacji tak, aby pasowaly do obecnej bazy i nie dublowaly istniejących encji. Ta specyfikacja definiuje kierunek produktu, a nie finalny SQL.
