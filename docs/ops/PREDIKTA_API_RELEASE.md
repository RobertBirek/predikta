# Publikacja API Predikty

## Zakres

Zadanie produkcyjne CI wykonuje `release-verified.sh` pod blokadą Git. Porównanie zaczyna się od nowszej z dwóch wdrożonych rewizji API i WWW. Zmiany plików TypeScript w `server/` poza `server/backups/` kwalifikują się do trybu `api`. Mogą im towarzyszyć testy, dokumentacja i znane skrypty operacyjne. Łączne zmiany WWW i API oraz współdzielony plik `src/features/domains/draws/calendar.ts` wybierają tryb `app`. Dla opcjonalnych kolumn dostępna jest [procedura rozszerzenia schematu](PREDIKTA_EXPAND_RELEASE.md). Inne migracje, zależności i konfiguracja kontenerów wymagają pełnej procedury.

Serwer musi działać na bieżącym schemacie i tolerować krótką równoległą pracę obu wersji. Różnice w narzędziach archiwizacji lub kontroli backupu zatrzymują wydanie. Nie uruchamiaj całego stosu w ramach naprawy błędu trybu API.

## Zgodność wersji

W `index.html` pole `predikta-api-contract` wskazuje numer kontraktu wymaganego przez interfejs. Nagłówek `X-Predikta-Api-Contracts` odpowiedzi `HEAD /api/health` wymienia obsługiwane numery oddzielone przecinkami. Starsza para bez obu deklaracji oznacza wersję 1. Nowy obraz musi zawierać deklarację.

Przed zmianą kontraktu najpierw wydaj API obsługujące oba numery, np. `1, 2`. Dopiero w kolejnym wydaniu zmień wymaganie WWW na `2`. Zachowaj obsługę starej wersji dla otwartych kart i na czas ewentualnego wycofania. Deklaracje trzeba potwierdzić testami zachowania endpointów.

## Wspólne wydanie

1. Tryb `app` buduje oba obrazy i przygotowuje pliki WWW w osobnym katalogu. Zapisuje poprzednie obrazy w jednym pliku `.previous`. Każdy obraz ma własny punkt odniesienia, nawet jeśli WWW i API były wydane oddzielnie.
2. Przed przełączeniem sprawdza obsługę obu interfejsów przez dotychczasowe i tymczasowe API. Po wymianie API sprawdza stary interfejs z nowym serwerem, przełącza katalog WWW i wykonuje testy kontrolne.
3. Zapisuje oba obrazy i SHA jednym zastąpieniem pliku konfiguracji. Zmiana nazwy wspólnego manifestu z `.candidate` na `.verified` zatwierdza wydanie. Do tej chwili błąd cofa najpierw WWW, następnie API i ustawienia.
4. Odzyskiwanie korzysta tylko z `api.pending`. Po zatwierdzeniu kończy sprzątanie i sprawdza obie wersje bez ponownego przełączania plików. Przy błędzie zachowaj dziennik do kolejnego uruchomienia pod blokadą.

## Przełączenie samego API

1. Zweryfikuj obrazy względem manifestów. Zbuduj wyłącznie `admincore-api`. Sprawdź dotychczasowe API, konfigurację Nginx oraz gotowość bootstrap.
2. Uruchom instancję tymczasową przez Compose bez zależności i bez publikacji portów. Po sprawdzeniu wersji dodaj jej alias `admincore-api` w sieci wewnętrznej dla zadań cyklicznych.
3. Przełącz sześć reguł Nginx przez test konfiguracji i łagodne przeładowanie. Zweryfikuj publiczne HTTPS, SHA oraz losowy identyfikator procesu zwracany przez `HEAD /api/health`. Caddy pozostaje bez zmian.
4. Odczekaj dwie kolejne kontrole bez aktywnych połączeń, odtwarzania kopii, migracji i bieżących synchronizacji. Limit oczekiwania wynosi 180 sekund. Wymień wyłącznie `admincore-api` z opcjami `--no-deps --no-build --pull never --wait`.
5. Skieruj ruch do właściwego kontenera, sprawdź jego identyfikator i przeprowadź testy kontrolne. Zapisz obraz API i SHA. Po zatwierdzeniu opróżnij instancję tymczasową, usuń ją i przywróć standardową nazwę w Nginx.

## Kontrola i awaria

Sprawdź `curl -fsS https://predikta.pl/api/health`, `curl -fsSI https://predikta.pl/api/health`, manifest `.runtime/releases/<SHA>-<run>-<attempt>.verified` i tożsamość pozostałych kontenerów. WWW zachowuje swoją wersję. Funkcje, backup i synchronizacje korzystają z wersji ostatniego pełnego wydania. Ręczne odtworzenie zadań przez Compose może wybrać nowszy obraz API.

Przed zatwierdzeniem błąd przywraca poprzedni obraz i ustawienia. Po zatwierdzeniu ponowienie kończy sprzątanie. Po nagłym przerwaniu kolejne wywołanie pod blokadą odczytuje `.runtime/releases/api.pending`. Przy konflikcie sprawdź plik `.previous`, identyfikatory obrazów, obie instancje i reguły `proxy_pass`. Zachowaj dziennik i działającą instancję do czasu potwierdzenia ruchu na właściwym serwerze.
