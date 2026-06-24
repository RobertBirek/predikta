# Predikta Knowledge Realignment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Przepisać główne pliki wiedzy repo tak, aby opisywały Prediktę jako platformę domenową z pierwszym modułem `domains/draws`, z pełnym uwzględnieniem neutralnego nazewnictwa i źródła legal/compliance.

**Architecture:** Ten plan zmienia tylko pliki wiedzy i źródła prawdy w rootcie repo. Nie rusza kodu domenowego, deploy docs w `docs/ops/`, ani technicznych nazw `admincore-*` w runtime. Najpierw osadza dokument legal/compliance w repo, potem przepisuje narrację produktu, model domenowy i zasady bezpieczeństwa, a na końcu robi spójnościowy sweep po terminologii.

**Tech Stack:** Markdown, repo docs, ripgrep, git, existing Predikta knowledge files

---

## File Map

- Create: `LEGAL_COMPLIANCE.md`
  - pełne źródło prawno-compliance dla Predikty, przeniesione do repo bez skrótów.
- Modify: `README.md`
  - opis produktu, źródła prawdy, architektura wysokiego poziomu, quick context.
- Modify: `PRD.md`
  - tożsamość produktu, cele, MVP, non-goals i sukces produktu.
- Modify: `DOMAIN_MODEL.md`
  - model platformowy i instancja pierwszego modułu `domains/draws`.
- Modify: `API.md`
  - kontrakty platformowe vs kontrakty domeny `draws`.
- Modify: `DB_SCHEMA.md`
  - neutralny słownik encji dla domeny `draws` i relacji z core.
- Modify: `SECURITY.md`
  - zasady compliance i bezpieczeństwa dla domeny `draws` i całej Predikty.
- Modify: `UX_UI_GUIDELINES.md`
  - neutralny język, shell compliance i zasady UI dla domen.
- Modify: `AGENTS.md`
  - framing repo jako Predikta, zasada `domains/<domain-key>`, link do legal source.

## Out of Scope For This Plan

- `docs/ops/*`
- `DEPLOYMENT.md`
- kod frontend/backend dla `domains/draws`
- migracje SQL i route-config
- rename technicznych nagłówków, envów i kontenerów `admincore-*`

### Task 1: Osadzenie źródła legal/compliance w repo

**Files:**

- Create: `LEGAL_COMPLIANCE.md`
- Modify: `README.md`
- Modify: `SECURITY.md`
- Modify: `AGENTS.md`

- [ ] **Step 1: Pokaż stan bazowy i brak lokalnego źródła compliance**

Run:

```bash
rg "LEGAL_COMPLIANCE|predikta_legal_compliance" README.md SECURITY.md AGENTS.md
```

Expected: brak trafień lub brak pełnego źródła prawnego w repo.

- [ ] **Step 2: Utwórz `LEGAL_COMPLIANCE.md` z pełną treścią zatwierdzonego dokumentu**

Wklej do `LEGAL_COMPLIANCE.md` pełny tekst z zatwierdzonego źródła `predikta_legal_compliance.md`, bez redakcyjnych skrótów. Nagłówek pliku ma zaczynać się tak:

```md
# PREDIKTA — Baza wiedzy prawno-compliance dla agenta AI

> **Cel dokumentu:** Trwały kontekst prawny dla każdego agenta AI wspierającego rozwój aplikacji **Predikta** (predikta.pl).
```

Zachowaj sekcje o:

- statusie prawnym Predikty,
- znakach towarowych i zakazie użycia brandów operatorów,
- art. 29 UGH,
- RODO,
- 18+,
- disclaimerach,
- obowiązkowych elementach aplikacji,
- czerwonych flagach,
- procedurach reagowania,
- checklistach release.

- [ ] **Step 3: Dodaj legal/compliance do źródeł prawdy**

W `README.md`, `SECURITY.md` i `AGENTS.md` dodaj jawne odwołanie do `LEGAL_COMPLIANCE.md`.

Snippet do `README.md` w sekcji źródeł prawdy:

```md
- LEGAL_COMPLIANCE.md
```

Snippet do `AGENTS.md` w sekcji scope lub safety:

```md
- `LEGAL_COMPLIANCE.md` jest obowiązkowym źródłem prawdy dla decyzji o copy, strukturze modułów domenowych, disclaimerach, 18+, cookies, AI consent i zakazie użycia brandów operatorów.
```

Snippet do `SECURITY.md` przy regułach ogólnych:

```md
- reguły prawno-compliance dla Predikty są opisane w `LEGAL_COMPLIANCE.md` i są traktowane jako twarde wymagania produktowe oraz bezpieczeństwa.
```

- [ ] **Step 4: Zweryfikuj, że plik i referencje istnieją**

Run:

```bash
rg "LEGAL_COMPLIANCE|predikta_legal_compliance" LEGAL_COMPLIANCE.md README.md SECURITY.md AGENTS.md
```

Expected: trafienia w nowym pliku i w trzech plikach referencyjnych.

- [ ] **Step 5: Commit**

```bash
git add LEGAL_COMPLIANCE.md README.md SECURITY.md AGENTS.md
git commit -m "docs: add legal compliance source for predikta"
```

### Task 2: Przepisanie tożsamości produktu i architektury wysokiego poziomu

**Files:**

- Modify: `README.md`
- Modify: `PRD.md`
- Modify: `AGENTS.md`

- [ ] **Step 1: Pokaż stare nazewnictwo produktu**

Run:

```bash
rg "Core Admin Panel|AdminCore" README.md PRD.md AGENTS.md
```

Expected: liczne trafienia opisujące produkt jako admin starter.

- [ ] **Step 2: Przepisz w `README.md` sekcję otwierającą i opis celu repo**

Zastąp otwarcie `README.md` treścią w tym kształcie:

```md
## Predikta

Predikta to polskojęzyczna platforma analityczno-statystyczna rozwijana na własnym, self-hosted fundamencie administracyjnym.

Repo łączy dwie warstwy:

- rdzeń operacyjny i administracyjny oparty o istniejący foundation stack,
- moduły domenowe rozwijane pod `domains/<domain-key>`.

Pierwszym planowanym modułem domenowym jest `domains/draws`, czyli neutralny moduł analizy historycznych losowań, statystyk, generatorów zestawów i prywatnego dziennika użytkownika.
```

Dodaj też krótką sekcję o granicach produktu:

```md
## Granice produktu

- Predikta nie jest operatorem hazardu.
- Predikta nie sprzedaje kuponów, nie przyjmuje stawek i nie gwarantuje wygranych.
- Moduły domenowe używają neutralnego nazewnictwa bez marek operatorów i nazw własnych gier.
```

- [ ] **Step 3: Przepisz `PRD.md` z perspektywy Predikty**

Nagłówek i sekcje otwierające mają przyjąć kształt:

```md
## Nazwa produktu

Predikta

## Typ produktu

Platforma analityczno-statystyczna z modułami domenowymi.

## Cel produktu

Dostarczyć własną platformę do budowy modułów analitycznych opartych o dane historyczne, modele AI, dzienniki użytkownika i bezpieczne operacje administracyjne.
```

Dodaj MVP w dwóch warstwach:

```md
### Platform Core

- auth
- profile
- role i permissions
- audit log
- admin settings
- AI Providers
- backup / restore / migrations

### Pierwszy moduł domenowy

- Analiza losowań
- Historia wyników
- Statystyki i snapshoty
- Generator zestawów z disclaimerem
- Dziennik użytkownika
- Import i synchronizacja danych
- AI explanations w modelu edukacyjnym
```

Dodaj non-goals:

```md
- brak afiliacji z operatorami gier,
- brak użycia marek operatorów jako struktury produktu,
- brak sprzedaży kuponów, stawek i wypłat,
- brak komunikacji sugerującej wyższą skuteczność lub gwarancję wyniku.
```

- [ ] **Step 4: Uzupełnij `AGENTS.md` o framing platformy domenowej**

Dodaj do `AGENTS.md` bloki w tym kształcie:

```md
## Product Framing

- Predikta jest produktem; odziedziczony admin foundation nie jest główną tożsamością repo.
- Nowe obszary biznesowe projektujemy jako `domains/<domain-key>`.
- Pierwszy zatwierdzony klucz domeny to `draws`.
- Nie używamy nazw operatorów, marek, nazw własnych gier ani ich identyfikacji wizualnej w strukturze produktu.
```

- [ ] **Step 5: Zweryfikuj nowe framing rules**

Run:

```bash
rg "Predikta|domains/<domain-key>|draws" README.md PRD.md AGENTS.md
```

Expected: trafienia z nową tożsamością produktu i wzorcem domenowym.

- [ ] **Step 6: Commit**

```bash
git add README.md PRD.md AGENTS.md
git commit -m "docs: reframe product as predikta domain platform"
```

### Task 3: Przepisanie modelu domenowego, API i schematu danych

**Files:**

- Modify: `DOMAIN_MODEL.md`
- Modify: `API.md`
- Modify: `DB_SCHEMA.md`

- [ ] **Step 1: Pokaż brak neutralnej warstwy domenowej**

Run:

```bash
rg "single-tenant|Core Admin Panel|admin settings|users|roles" DOMAIN_MODEL.md API.md DB_SCHEMA.md
```

Expected: dokumenty opisują głównie admin foundation, bez neutralnego modelu `domains/draws`.

- [ ] **Step 2: Przepisz w `DOMAIN_MODEL.md` wstęp i dodaj wspólne pojęcia domenowe**

W sekcji otwierającej ustaw taki kierunek:

```md
## Cel

Model domenowy, model danych i reguły biznesowe dla Predikty jako platformy modułów domenowych.

## Warstwy modelu

- platform core,
- domain framework,
- domain instances.
```

Dodaj wspólne pojęcia:

```md
### Pojęcia wspólne

- domain
- external_source
- dataset
- import_job
- sync_job
- analysis_snapshot
- generator_request
- generated_set
- user_journal_entry
- outcome_record
- ai_explanation
```

Dodaj instancję pierwszej domeny:

```md
### Domain instance: draws

- analiza losowań historycznych,
- definicje gier w neutralnej taksonomii,
- wyniki i stopnie wygranych jako dane referencyjne,
- statystyki i snapshoty,
- prywatny dziennik użytkownika,
- generator zestawów i AI explanation z disclaimerem.
```

- [ ] **Step 3: Przepisz `API.md` na kontrakty platformowe plus domena `draws`**

Dodaj nowy układ sekcji:

```md
## Platform API

- bootstrap
- auth
- backups
- migrations
- ai providers
- api keys

## Domain API: draws

- listDrawGames
- listDrawResults
- getDrawStatistics
- generateSet
- listUserJournalEntries
- createUserJournalEntry
- startDrawImport
- startDrawSync
- requestDrawAiExplanation
```

Przy domenie `draws` wpisz zasady:

```md
- brak nazw operatorów w kontraktach publicznych,
- brak odpowiedzi sugerujących wygraną,
- AI output musi zawierać disclaimer,
- sync i import przechodzą przez trusted backend paths.
```

- [ ] **Step 4: Przepisz `DB_SCHEMA.md` na neutralny słownik encji**

Dodaj sekcję encji domeny `draws` w tym kształcie:

```md
### draw_games

### draw_results

### draw_result_tiers

### draw_stats_snapshots

### generated_sets

### user_draw_journal

### user_draw_favorites

### user_draw_transactions

### draw_imports

### draw_sync_jobs

### draw_ai_explanations
```

Każda encja powinna dostać:

- cel,
- pola kluczowe,
- ownership,
- zasady RLS,
- relację do platform core.

Nie przenoś brandowych nazw tabel ani struktur 1:1 z draftu. Zamiast tego opisz neutralne odpowiedniki.

- [ ] **Step 5: Zweryfikuj neutralny słownik domenowy**

Run:

```bash
rg "domain|draws|draw_games|draw_results|generated_sets|user_draw_journal" DOMAIN_MODEL.md API.md DB_SCHEMA.md
```

Expected: trafienia w nowych sekcjach domenowych.

- [ ] **Step 6: Commit**

```bash
git add DOMAIN_MODEL.md API.md DB_SCHEMA.md
git commit -m "docs: define predikta domain model and draws vocabulary"
```

### Task 4: Przepisanie bezpieczeństwa i UX pod domeny oraz compliance shell

**Files:**

- Modify: `SECURITY.md`
- Modify: `UX_UI_GUIDELINES.md`

- [ ] **Step 1: Pokaż brak wymagań compliance shell**

Run:

```bash
rg "18\+|cookies|responsible|disclaimer|operator|brand" SECURITY.md UX_UI_GUIDELINES.md
```

Expected: mało lub brak trafień dla nowej warstwy compliance produktu.

- [ ] **Step 2: Dodaj do `SECURITY.md` reguły domenowe dla Predikty**

Wstaw sekcję w tym kształcie:

```md
## Product Compliance Rules

- Predikta nie jest operatorem hazardu.
- Produkt nie może sugerować gwarancji wyniku ani zwiększonej skuteczności.
- Struktura produktu nie używa nazw operatorów, marek ani nazw własnych gier.
- Generator i AI explanation wymagają widocznego disclaimera.
- Dla odpowiednich obszarów wymagane są: 18+, cookies consent, linki prawne, usunięcie konta, eksport danych.
- Integracje reklamowe i afiliacyjne z hazardem są zabronione.
```

Dodaj też checklistę bezpieczeństwa domeny:

```md
## Domain `draws` Safety Checks

- trusted sync/import paths only,
- no secrets in client,
- AI consent where required,
- journal data owned by the user,
- deletion/export supported,
- copy and UI labels reviewed against `LEGAL_COMPLIANCE.md`.
```

- [ ] **Step 3: Dodaj do `UX_UI_GUIDELINES.md` shell compliance i neutralny język**

Wstaw sekcję w tym kształcie:

```md
## Domain Modules

- nowe moduły biznesowe projektujemy jako `domains/<domain-key>`.
- nazwy ekranów, tras i sekcji są neutralne i nie używają marek operatorów.

## Compliance Shell

- stopka aplikacji zawiera linki prawne i kontakt do administratora,
- generator i AI surfaces pokazują disclaimer,
- odpowiednie wejścia do aplikacji obsługują 18+ i cookies consent,
- UI nie używa brandowych kolorów, logo ani nazw operatorów jako nawigacji.
```

- [ ] **Step 4: Zweryfikuj nowe reguły bezpieczeństwa i UX**

Run:

```bash
rg "domains/<domain-key>|18\+|disclaimer|operator|cookies|compliance" SECURITY.md UX_UI_GUIDELINES.md
```

Expected: trafienia w nowych sekcjach.

- [ ] **Step 5: Commit**

```bash
git add SECURITY.md UX_UI_GUIDELINES.md
git commit -m "docs: add predikta compliance and domain ux rules"
```

### Task 5: Końcowy sweep terminologii i spójności

**Files:**

- Modify: `README.md`
- Modify: `PRD.md`
- Modify: `DOMAIN_MODEL.md`
- Modify: `API.md`
- Modify: `DB_SCHEMA.md`
- Modify: `SECURITY.md`
- Modify: `UX_UI_GUIDELINES.md`
- Modify: `AGENTS.md`
- Modify: `LEGAL_COMPLIANCE.md` only if formatting cleanup is needed without changing legal meaning

- [ ] **Step 1: Znajdź stare framing references po zmianach**

Run:

```bash
rg "Core Admin Panel|admin starter|starter SaaS|/opt/admincore|optimacore" README.md PRD.md DOMAIN_MODEL.md API.md DB_SCHEMA.md SECURITY.md UX_UI_GUIDELINES.md AGENTS.md
```

Expected: brak trafień produktowych albo tylko techniczne, jawnie uzasadnione wzmianki o odziedziczonym foundation.

- [ ] **Step 2: Znajdź zabronione nazewnictwo brandowe w wiedzy produktu**

Run:

```bash
rg "lotto|Lotto|eurojackpot|mini lotto|multi multi|kaskada|keno|joker|ekstra" README.md PRD.md DOMAIN_MODEL.md API.md DB_SCHEMA.md SECURITY.md UX_UI_GUIDELINES.md AGENTS.md
```

Expected: brak trafień w wiedzy produktowej. Dopuszczalne wyjątki tylko w `LEGAL_COMPLIANCE.md`, jeśli cytuje ograniczenia prawne.

- [ ] **Step 3: Sprawdź spójność klucza domeny**

Run:

```bash
rg "domain_draws|domains/draws|Analiza losowań" README.md PRD.md DOMAIN_MODEL.md API.md DB_SCHEMA.md SECURITY.md UX_UI_GUIDELINES.md AGENTS.md
```

Expected: spójne użycie jednego klucza domeny i jednej nazwy UI.

- [ ] **Step 4: Zrób szybki sanity check diffu**

Run:

```bash
git diff -- README.md PRD.md DOMAIN_MODEL.md API.md DB_SCHEMA.md SECURITY.md UX_UI_GUIDELINES.md AGENTS.md LEGAL_COMPLIANCE.md
```

Expected: diff pokazuje wyłącznie uzgodnioną zmianę framingu, domen i compliance.

- [ ] **Step 5: Final commit**

```bash
git add README.md PRD.md DOMAIN_MODEL.md API.md DB_SCHEMA.md SECURITY.md UX_UI_GUIDELINES.md AGENTS.md LEGAL_COMPLIANCE.md
git commit -m "docs: align predikta knowledge with domain platform"
```

## Self-Review Notes

- Spec coverage: ten plan pokrywa źródło legal/compliance, framing produktu, domain framework, domenę `draws`, neutralne nazewnictwo, bezpieczeństwo i UX. Świadomie nie pokrywa `docs/ops/*` ani implementacji kodu.
- Placeholder scan: plan nie używa `TODO`, `TBD`, ani odwołań typu "similar to task".
- Type consistency: klucz domeny jest wszędzie `draws`, a klucz modułu `domain_draws`.

## Follow-up Plan Needed

Po wykonaniu tego planu przygotuj osobny plan dla:

- `docs/ops/*` i `DEPLOYMENT.md`,
- implementacji kodu `domains/draws`,
- migracji schematu i route integration.
