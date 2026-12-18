# Publikacja interfejsu Predikty

Zadanie produkcyjne CI wykonuje `release-verified.sh` pod blokadą Git po sprawdzeniu SHA. Porównaj kandydata z nowszą z dwóch rewizji (API i WWW) poleceniem `python3 -B deploy/scripts/lib/web_release.py scope SHA_OSTATNIEGO_WYDANIA SHA_KANDYDATA`.

- `ops` sprawdza istniejące obrazy, zawartość WWW i działanie usług.
- `web` buduje obraz z plikami Vite. Przełącza je w działającym Nginx bez wywoływania API administracyjnego Caddy, wymiany kontenerów ani migracji.
- `api` wymienia wyłącznie serwer Node. Szczegóły opisuje [procedura publikacji API](PREDIKTA_API_RELEASE.md).
- `app` publikuje API i WWW ze wspólnym zatwierdzeniem. Obejmuje również zmiany współdzielonego pliku `calendar.ts`. Przed publikacją sprawdź [zgodność wersji i zasady odzyskiwania](PREDIKTA_API_RELEASE.md#zgodność-wersji).
- `expand-api` i `expand-app` dodają [opcjonalne kolumny](PREDIKTA_EXPAND_RELEASE.md) przed przełączeniem API.
- `full` stosuje procedurę całego stosu. Zmiany modułu kopii zapasowych, zależności, pozostałych migracji, konfiguracji Nginx i nieznanych ścieżek wymagają tego trybu. Zaplanuj możliwość przerwy w dostępności.

## Co działa na produkcji

`ADMINCORE_WEB_IMAGE` wskazuje obraz z aktywnymi plikami. Identyfikator obrazu uruchomionego Nginx może być starszy. Zapisuje go plik `.runtime/releases/<SHA>-<run>-<attempt>.runtime`, którego suma jest w manifeście `.verified`. Endpoint `/api/health` wskazuje wersję API.

Przy pierwszym przejściu starszy Nginx otrzymuje tylko zmianę ścieżki root, test konfiguracji i łagodne przeładowanie z tymi samymi plikami. Klasyfikator dopuszcza wyłącznie tę konkretną zmianę oraz odpowiadające jej utworzenie dowiązania w Dockerfile. Kolejne publikacje podmieniają dowiązanie `/usr/share/nginx/current` na `release-<SHA>` jednym wywołaniem mv. Katalog bazowy `html` pozostaje na miejscu.

Restart zachowuje katalog w warstwie kontenera. Odtworzenie kontenera przez Compose z zapisanym obrazem przywraca ten sam zestaw plików w `html`. Obraz zawiera także poprzednią generację zasobów Vite. Przy następnym wdrożeniu sprzątane są starsze katalogi poza bieżącym i bazowym.

## Kontrola i awaria

Po publikacji sprawdź z katalogu repozytorium wskazany manifest, sumy plików, publiczną stronę i stan API. Podaj pełne wartości SHA i identyfikatora uruchomienia CI.

```bash
ref="predikta-web:$SHA"
proof=".runtime/releases/$SHA-$RUN-$ATTEMPT.verified"
tail -n +5 "$proof" | sha256sum --quiet -c -
python3 -B deploy/scripts/lib/web_release.py verify "$ref" "$(docker image inspect -f '{{.Id}}' "$ref")" "$proof"
bash deploy/scripts/smoke-test.sh
```

W trybie `web` błąd przed zatwierdzeniem przywraca poprzedni katalog i ustawienie obrazu. Po nagłym przerwaniu procesu pierwsze kolejne uruchomienie procedury pod blokadą sprawdza `.runtime/releases/web.pending` i kończy odzyskiwanie. Jeśli zmienił się kontener lub wykryto obce zmiany, sprawdź identyfikatory, aktywne dowiązanie, plik `.previous` i ostatni manifest. Zachowaj oba obrazy i dziennik do rozwiązania konfliktu. Unikaj pełnego `compose up` jako sposobu naprawy samego WWW.
