# Immutable harness restore drillu

**Data:** 2026-09-01
**Status:** zatwierdzony projekt

## Cel

Testy trust root uruchamiają fixture wyłącznie przez zatwierdzony obraz z własnym, niezmiennym entrypointem. Kod checkoutu i mocki nie wykonują się jako root.

## Obraz

Repo zawiera Dockerfile wyłącznie jako źródło obrazu `predikta-test-trust-root`. Zaufany release pipeline buduje obraz i publikuje digest. CI oraz lokalny harness przyjmują wyłącznie przypięty digest i odpowiadający local image ID; nie budują obrazu z checkoutu testowanego PR.

Entry point obrazu jest częścią obrazu, nie bind-mountem. Jako root kopiuje `/source` readonly do prywatnego tmpfs `/fixture`, ustawia `root:root` i usuwa zapis group/other. Następnie uruchamia wrapper przez `setpriv` jako przekazany numeryczny UID/GID. Nie interpretuje argumentów jako kodu, nie uruchamia Node, mocków ani skryptów z `/source` w fazie root.

## Mounty i środowisko

`/source` i `/case` są kanonicznie rozłączne. `/source` jest readonly, `/case` zawiera wyłącznie dane, logi i work root testu. Mocki po zrzuceniu UID znajdują się w osobnym readonly mountcie i entrypoint ujawnia je dopiero dla procesu nie-root.

Harness przekazuje wrapperowi wyłącznie allowlistowane zmienne, w tym `COMPOSE_PROJECT_NAME`; nie dziedziczy `.env` ani środowiska hosta.

## Lifecycle

Harness zapisuje ID po `docker run` przed asercją. Zagnieżdżony finalizer weryfikuje image, etykietę, brak sieci, capabilities, mounty i limity, usuwa tylko zweryfikowany ID oraz potwierdza brak kontenera. Wszystkie scenariusze, w tym runtime runner, używają wspólnego harnessu.
