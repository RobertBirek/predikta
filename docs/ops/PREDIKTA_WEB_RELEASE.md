# Publikacja interfejsu Predikty

Zadanie produkcyjne CI wykonuje `release-verified.sh` pod blokadą Git po sprawdzeniu dokładnego SHA. O trybie decyduje różnica względem działającego obrazu WWW. Sprawdź ją bez modyfikacji środowiska poleceniem `python3 -B deploy/scripts/lib/web_release.py scope SHA_WWW SHA_KANDYDATA`.

- `ops` sprawdza istniejące obrazy i uruchamia testy kontrolne.
- `web` buduje i wymienia wyłącznie `admincore-web`. Nie uruchamia migracji. W konfiguracji zmienia wyłącznie `ADMINCORE_WEB_IMAGE`. Endpoint `/api/health` wskazuje nadal SHA serwera.
- `full` stosuje dotychczasową procedurę całego stosu. Zmiany API, współdzielonego pliku calendar.ts, zależności, migracji i nieznanych ścieżek wymagają tego trybu. Zaplanuj możliwość przerwy w dostępności.

## Przełączenie

Dotyczy hosta Predikty z kontenerem Caddy, sieciami predikta_internal i proxy oraz trasami predikta.pl, www.predikta.pl i preview.predikta.pl. Obraz zawiera także poprzednią generację zasobów Vite. Caddy kieruje ruch do sprawdzonej kopii nowego WWW na czas wymiany właściwego kontenera. Zmiana przez lokalne API Caddy dotyczy tylko adresów upstream i wymaga zgodności ETag. Reguły dostępu i Caddyfile pozostają na miejscu.

Po przywróceniu tras sprawdź manifest `.runtime/releases/<SHA>-<run>-<attempt>.verified`, identyfikatory obrazów, stronę logowania, skrypty JS z HTML, wersję API i czasy uruchomienia bazy oraz Realtime. Plik `.previous` zawiera identyfikator i tag poprzedniego WWW.

## Awaria

Błąd po rozpoczęciu wymiany uruchamia przywracanie poprzedniego obrazu. Jeżeli ten krok się nie powiedzie, pozostaw kontener przejściowy obsługujący ruch. Sprawdź identyfikator starego obrazu względem manifestu oraz trasy Caddy. Pod blokadą `predikta-release.lock` przywróć poprzednie WWW przez Compose z produkcyjnymi plikami oraz opcjami `up -d --no-deps --no-build --pull never --wait admincore-web` i jawnym poprzednim ADMINCORE_WEB_IMAGE. Po potwierdzeniu odpowiedzi WWW i API skieruj obie trasy do predikta-admincore-web-1:80. Sprawdź również dostęp do podglądu i zgodność konfiguracji przy następnym uruchomieniu. Usuń kopię przejściową dopiero po weryfikacji. Nie wywołuj pełnego wdrożenia jako obejścia błędu WWW.
