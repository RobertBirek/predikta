---
description: Pełna weryfikacja projektu (typecheck → lint → test → build).
---

Z katalogu głównego uruchom kolejno cztery kontrole. Zastosuj testowe zmienne Vite z `AGENTS.md`. Wykonaj niezależne kontrole także po błędzie wcześniejszej:

1. `npm run typecheck`
2. `npm run lint`
3. `npm run test`
4. `npm run build`

Sprawdź `git diff --check` i nowe pliki. Dla zmian schematu, RLS lub RPC wykonaj test SQL i REST według `predikta-migration`. Po zmianach operacyjnych uruchom `python3 -B scripts/test-operations.py`. Dla zmian zależności wykonaj `npm audit` i `npm audit --omit=dev`.

Podaj osobno wyniki kroków, liczbę testów, pominięcia, ostrzeżenia i konkretne blokady. Nie zmieniaj trwałej bazy ani nie publikuj buildu.
