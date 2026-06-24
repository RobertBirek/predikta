# Predikta Domain Platform Design

## Scope

This spec defines the approved direction for turning `/opt/predikta` from an AdminCore clone into Predikta as a domain platform.

Included:

- repositioning Predikta as the product and AdminCore as the technical foundation,
- defining the domain module framework for future business modules,
- defining the first module as a neutral draw-analysis domain,
- mapping which knowledge files must change,
- defining naming and compliance rules for code, routes, UI, and docs,
- defining a safe migration shape for business logic from the draft source app at `/opt/lotto/app`.

Excluded:

- direct implementation of frontend or backend business code,
- mass renaming of technical `admincore-*` service names and headers,
- migration of real secrets, runtime data, or deploy volumes,
- public marketing copy or legal text finalization by a lawyer,
- speculative design for future domains beyond the shared framework.

## Context

`/opt/predikta` still describes itself as Core Admin Panel in the main knowledge files, even though the repo already contains a working admin foundation, self-hosted deploy stack, and Node API.

The draft source app at `/opt/lotto/app` contains the first real business slice. That draft is useful as a source of domain logic, screens, migrations, and workflows, but it is not safe to copy as-is because:

- it uses brand-adjacent language and a domain-specific identity,
- parts of the draft write directly from the client to Supabase tables,
- its docs drift from the actual schema and code,
- Predikta now has stricter legal and compliance constraints.

The legal compliance source `predikta_legal_compliance.md` adds non-negotiable rules:

- Predikta is an analytical and educational SaaS, not a gambling operator,
- Predikta must not promise wins or prediction effectiveness,
- Predikta must not use operator brands, logos, or visual identity as product structure,
- Predikta needs explicit compliance features such as 18+, consent, disclaimers, data rights, and clear legal links.

## Decision

Use a three-layer product model:

1. Predikta remains the top-level product.
2. AdminCore remains the technical foundation for auth, RBAC, audit, settings, deploy, backup, and runtime operations.
3. Business functionality moves into a domain framework under `domains/<domain-key>`.

The first domain module uses the neutral key `draws`.

This module is not a branded lottery module. It is a neutral historical draw-analysis module that can host:

- draw history,
- statistics,
- generated number sets,
- personal journal data,
- imports,
- synchronization with external operator data,
- AI explanations with required disclaimers.

## Naming Rules

These rules are hard requirements.

- Do not use operator names, protected game names, brand names, or logos in module names, routes, folder names, seeds, public UI labels, or product documentation.
- Do not create brand-shaped routes, folders, or module keys.
- Do not carry over draft color language or imagery that suggests operator affiliation.
- Treat third-party game names as external reference data only, never as the product structure.

Approved technical pattern:

- domain root: `domains`,
- first module key: `draws`,
- module key in config: `domain_draws`,
- frontend area: `src/features/domains/draws`,
- backend area: `server/domains/draws`,
- route namespace: `/app/draws/*` or equivalent app-scoped routing.

Approved UI language:

- `Analiza losowań`,
- `Historia losowań`,
- `Statystyki`,
- `Generator`,
- `Dziennik`,
- `Import`,
- `Synchronizacja`.

Disallowed UI language for product structure:

- operator names,
- official game brand names,
- claims of prediction certainty,
- claims of higher chances of winning.

## Product Architecture

### 1. Platform Core

This layer stays close to the existing Predikta/AdminCore implementation:

- auth,
- user accounts,
- roles and permissions,
- audit logs,
- admin settings,
- AI provider configuration,
- storage and uploads,
- backup, restore, migrations,
- runtime bootstrap,
- deploy and instance tooling.

This layer stays generic and reusable.

### 2. Domain Framework

Predikta adds a domain framework for business modules. Each domain should fit the same mental model:

- external data sources,
- normalized domain entities,
- imports and synchronization jobs,
- analysis views,
- optional generators or scenario builders,
- user-owned journal data,
- compliance and audit hooks,
- AI augmentation through existing provider infrastructure.

This framework lets future modules reuse the same patterns without forcing predictions, gambling language, or operator-specific naming into the platform.

### 3. First Domain: `domains/draws`

The first domain module reuses the business shape from the draft application, but it must be neutralized.

Core responsibilities:

- store and display historical draw results,
- manage abstract draw game definitions,
- compute and display statistical summaries,
- generate number sets for analytical and entertainment use,
- let users keep a private journal of sets, plays, costs, and outcomes,
- support CSV import and external sync,
- generate AI explanations that keep the required disclaimer language.

The module must not imply:

- affiliation with any operator,
- guaranteed outcomes,
- predictive certainty,
- gambling advice.

## Migration Shape From The Draft

Predikta should not import the draft as a second application. It should absorb only the reusable domain logic.

### Keep as source material

Use the draft as source material for:

- page and workflow inventory,
- reusable UI patterns for analytics screens,
- database concepts for draws, results, tiers, stats, generated sets, journals, imports, and sync jobs,
- helper logic for schedules, set generation, and result mapping,
- external sync and AI explanation workflows.

### Do not copy directly

Do not copy directly:

- branded names,
- routes and folder names tied to a protected brand,
- raw legal text from draft UI without review,
- deploy secrets or runtime files,
- direct client mutations of critical tables,
- draft docs that contradict the actual schema.

### Neutralization pass

Before any code migration, apply a neutralization pass:

- rename folders, routes, hooks, components, and table concepts to neutral domain terms,
- remove or replace operator-facing copy,
- replace brand-specific visuals,
- move privileged mutations behind backend or trusted DB paths,
- align AI flows with Predikta AI Providers and consent rules,
- align user data handling with Predikta deletion/export/compliance requirements.

## Knowledge File Update Plan

### `README.md`

Rewrite the project description so Predikta is the product.

Required changes:

- describe Predikta as an analytical platform,
- state that AdminCore is the foundation, not the product identity,
- introduce the `domains/<domain-key>` model,
- introduce `domains/draws` as the first approved module,
- mention compliance boundaries: no operator affiliation, no win guarantees.

### `PRD.md`

Replace the current Core Admin Panel framing with:

- product identity: Predikta,
- platform scope,
- domain framework,
- first module MVP: `Analiza losowań`,
- non-goals around gambling operations, branded operator experiences, and guarantee-style messaging.

### `DOMAIN_MODEL.md`

Define shared platform concepts first:

- domain,
- external source,
- normalized dataset,
- analysis,
- generator,
- user journal,
- outcome,
- sync job,
- import,
- AI explanation.

Then define how `domains/draws` instantiates them.

### `API.md`

Split the contract into:

- platform endpoints,
- domain endpoints for `domains/draws`.

The `draws` domain should cover:

- listing games and draw results,
- reading statistical snapshots,
- generating analytical sets,
- reading and mutating private journal data,
- starting sync and import jobs,
- requesting AI explanations through trusted paths.

### `DB_SCHEMA.md`

Document the future schema in neutral terms.

Do not preserve brand-shaped names where a neutral name is better.

Expected neutral shape:

- `draw_games`,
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

The final implementation can refine names, but the spec should push the repo toward a domain-safe vocabulary.

### `SECURITY.md`

Add platform-wide compliance rules:

- 18+ access guard for relevant areas,
- disclaimer requirement for generator and AI,
- no claims of guaranteed outcomes,
- no operator logos or brand-driven identity,
- no gambling ads or affiliate integrations,
- secrets server-side only,
- export and account deletion requirements,
- consent and profiling controls for AI and analytics.

### `UX_UI_GUIDELINES.md`

Preserve the analytical dashboard feel from the draft while removing operator cues.

Required rules:

- dark-first and data-dense is acceptable,
- neutral visual language only,
- no operator color mimicry,
- disclaimers must be visible where required,
- legal links and responsible-play information must have a stable place in the app shell.

### `AGENTS.md`

Keep the repo architecture rules, but update the product framing:

- Predikta is the product,
- AdminCore is the inherited foundation,
- new business work goes into `domains/<domain-key>`,
- the first domain key is `draws`,
- neutral naming is mandatory.

### Legal knowledge file

Add `predikta_legal_compliance.md` into the repo as a first-class knowledge source, either:

- as a dedicated `LEGAL_COMPLIANCE.md`, or
- as a referenced document in `docs/` with links from `README.md`, `SECURITY.md`, and `AGENTS.md`.

The full legal text should stay intact. A short summary in `SECURITY.md` is not enough by itself.

## Compliance Design

Predikta needs a shared compliance layer because the first business module deals with sensitive behavior and regulated-adjacent language.

Required product capabilities:

- 18+ confirmation flow,
- consent banner with equal reject/accept visibility,
- legal footer with privacy, terms, cookies, contact, and responsible-play links,
- visible non-affiliation language where relevant,
- AI disclaimer near every AI generation surface,
- account deletion flow,
- user data export flow,
- consent handling for AI and analytics where required.

Required content rules:

- do not promise wins,
- do not imply better chances,
- do not imply affiliation with operators,
- do not advertise gambling services,
- do not use operator brand language as navigation structure.

## Backend Shape

Predikta should prefer trusted write paths for the `draws` domain.

Use the existing Node API and secure DB/RPC patterns for:

- sync jobs,
- imports,
- AI explanation requests,
- journal mutations that need audit or validation,
- future operator data adapters.

Simple user-owned reads can stay close to existing Supabase patterns when RLS is enough, but the design should default to backend control for anything that:

- uses secrets,
- triggers external integrations,
- performs bulk writes,
- has legal or audit impact.

## Risks

- A shallow copy of the draft would drag brand-specific structure and unsafe direct mutations into Predikta.
- A premature mass rename of `admincore-*` technical internals could break deploy, tests, and runtime contracts before product value lands.
- Over-generalizing the platform now could create empty abstractions with no proven use.
- Ignoring the legal compliance source would create avoidable launch risk in copy, IA, and feature design.

## Success Criteria

- Predikta knowledge files describe Predikta rather than Core Admin Panel.
- The repo defines a stable domain framework under `domains/<domain-key>`.
- The first module is documented as `domains/draws` with neutral product language.
- The migration plan separates reusable business logic from draft-specific branding and unsafe patterns.
- Legal compliance becomes a first-class source in the repo.
- Future implementation work can proceed without re-deciding product identity, naming, or compliance boundaries.
