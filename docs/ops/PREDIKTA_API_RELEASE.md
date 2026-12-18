# Publikacja API Predikty

## Zakres

Zadanie produkcyjne CI wykonuje `release-verified.sh` pod blokadą Git. Porównanie zaczyna się od nowszej z dwóch wdrożonych rewizji API i WWW. Zmiany plików TypeScript w `server/` poza `server/backups/` kwalifikują się do trybu `api`. Mogą im towarzyszyć testy, dokumentacja i znane skrypty operacyjne. Łączne zmiany WWW i API, migracje, zależności, współdzielony kalendarz i konfiguracja kontenerów nadal wymagają pełnej procedury.

Serwer musi działać na bieżącym schemacie i tolerować krótką równoległą pracę obu wersji. Różnice w narzędziach archiwizacji lub kontroli backupu zatrzymują wydanie. Nie uruchamiaj całego stosu w ramach naprawy błędu trybu API.

## Przełączenie

1. Zweryfikuj obrazy względem manifestów. Zbuduj wyłącznie `admincore-api`. Sprawdź dotychczasowe API, konfigurację Nginx oraz gotowość bootstrap.
2. Uruchom instancję tymczasową przez Compose bez zależności i bez publikacji portów. Po sprawdzeniu wersji dodaj jej alias `admincore-api` w sieci wewnętrznej dla zadań cyklicznych.
3. Przełącz sześć reguł Nginx przez test konfiguracji i łagodne przeładowanie. Zweryfikuj publiczne HTTPS, SHA oraz losowy identyfikator procesu zwracany przez `HEAD /api/health`. Caddy pozostaje bez zmian.
4. Odczekaj dwie kolejne kontrole bez aktywnych połączeń, odtwarzania kopii, migracji i bieżących synchronizacji. Limit oczekiwania wynosi 180 sekund. Wymień wyłącznie `admincore-api` z opcjami `--no-deps --no-build --pull never --wait`.
5. Skieruj ruch do właściwego kontenera, sprawdź jego identyfikator i przeprowadź testy kontrolne. Zapisz obraz API i SHA. Po zatwierdzeniu opróżnij instancję tymczasową, usuń ją i przywróć standardową nazwę w Nginx.

## Kontrola i awaria

Sprawdź `curl -fsS https://predikta.pl/api/health`, `curl -fsSI https://predikta.pl/api/health`, manifest `.runtime/releases/<SHA>-<run>-<attempt>.verified` i tożsamość pozostałych kontenerów. WWW zachowuje swoją wersję. Funkcje, backup i synchronizacje korzystają z wersji ostatniego pełnego wydania. Ręczne odtworzenie zadań przez Compose może wybrać nowszy obraz API.

Przed zatwierdzeniem błąd przywraca poprzedni obraz i ustawienia. Po zatwierdzeniu ponowienie kończy sprzątanie. Po nagłym przerwaniu kolejne wywołanie pod blokadą odczytuje `.runtime/releases/api.pending`. Przy konflikcie sprawdź plik `.previous`, identyfikatory obrazów, obie instancje i reguły `proxy_pass`. Zachowaj dziennik i działającą instancję do czasu potwierdzenia ruchu na właściwym serwerze.
