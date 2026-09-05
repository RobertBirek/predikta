# Zaufany harness fixture restore drillu

**Data:** 2026-09-01
**Status:** zatwierdzony projekt

## Cel

Testy wrappera uruchamiają produkcyjny trust root bez osłabienia jego wymagań, bez `chown` checkoutu i bez wykonywania kodu testowego jako root.

## Model uruchomienia

Harness używa zatwierdzonego lokalnego image ID. Kontener startuje bez sieci, capabilities i podwyższonych uprawnień. Stały entrypoint obrazu kopiuje bind-mounted readonly source bundle do własnego tmpfs `/fixture`, nadaje plikom `root:root` i tryb readonly, po czym uruchamia wrapper przez `setpriv` jako UID/GID procesu testowego.

Kod bundle nigdy nie wykonuje się podczas fazy root. Katalog `/case` pozostaje osobnym mountem dla danych testowych, należy do UID/GID testu i zawiera tylko markery, logi oraz work root fixture.

## Bundle i mocki

Helper kopiuje pełną allowlistę z manifestu bundle po finalnych patchach fixture i oblicza manifest od nowa. Literalne hashe trust root w wrapperze odpowiadają niezmienionym plikom `backup-health.sh` i `restore-drill-bundle-verify.mjs`.

Wrapper używa stałego systemowego PATH. Harness montuje readonly mocki wyłącznie w wymaganych systemowych ścieżkach oraz nie podmienia systemowego Node. Testy recovery wywołują awarie przez mocki narzędzi uruchamianych po przejściu trust root, a nie przez patchowanie zakotwiczonych helperów.

## Cleanup

Harness zapisuje ID kontenera zaraz po uruchomieniu, przed inspekcjami. Zagnieżdżony `finally` usuwa tylko kontener zgodny z image ID, etykietą runu i profilem bezpieczeństwa; następnie potwierdza jego brak.
