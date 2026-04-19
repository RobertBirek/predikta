## Opis zmian
<!-- Krótki opis co zostało zmienione i dlaczego -->

## Typ zmiany
- [ ] Nowa funkcjonalność (feature)
- [ ] Poprawka błędu (bugfix)
- [ ] Refaktoryzacja (refactor)
- [ ] Dokumentacja (docs)
- [ ] Testy (tests)
- [ ] Inne (security, performance, itp.)

## Obszar dotknięty zmianą
<!-- Zaznacz wszystkie pasujące -->
- [ ] UI / UX
- [ ] Logika biznesowa
- [ ] Supabase (DB / RLS / Edge Functions)
- [ ] Auth / RBAC
- [ ] API / Webhooks
- [ ] Testy
- [ ] Dokumentacja
- [ ] DevOps / Deployment

## Checklist

### Dla zmian w kodzie (Codex)
- [ ] Backend waliduje logikę krytyczną
- [ ] Sprawdzone uprawnienia (permissions / RLS)
- [ ] Krytyczne akcje są audytowane (audit log)
- [ ] Edge case'y przetestowane
- [ ] Brak regresji w UI
- [ ] `npm run typecheck` przechodzi
- [ ] `npm run lint` przechodzi
- [ ] `npm run test` przechodzi

### Dla zmian w UI (Lovable)
- [ ] Zmiana jest spójna z istniejącym UI
- [ ] Nie zmienia niejawnie flow krytycznych obszarów
- [ ] Nie wprowadza chaosu w design systemie
- [ ] Gotowe do bezpiecznej implementacji przez Codex

## Testy
<!-- Opisz jak zostały przetestowane zmiany -->
- [ ] Testy jednostkowe
- [ ] Testy integracyjne
- [ ] Testy E2E (Playwright)
- [ ] Testy manualne

## Powiązane zadania
<!-- Linki do powiązanych PR, issue, tasków -->
- Closes #
- Related to #
- Task: 

## Dodatkowe informacje
<!-- Cokolwiek innego co powinien wiedzieć reviewer -->

## Breaking changes
<!-- Czy zmiana wprowadza breaking changes? Jeśli tak, opisz migrację -->
- [ ] Nie
- [ ] Tak - opis poniżej:

---

**Reviewer:** @mention
**Autor:** @mention

<!-- 
Upewnij się że PR spełnia Definition of Done dla swojego obszaru:
- Codex: AGENTS.md → Definition of Done dla zmiany od Codex
- Lovable: AGENTS.md → Definition of Done dla zmiany od Lovable
-->
