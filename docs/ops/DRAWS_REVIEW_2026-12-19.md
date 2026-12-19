# Kontrola wyników z 19 grudnia 2026

Skrypt `scripts/draw-repair/audit-pools.sql` sprawdził rozmiar, zakres i unikalność liczb głównych w 1 398 491 wynikach dziesięciu gier. Do kontroli historycznego zakresu Mini Lotto przyjęto pulę 49 liczb do końca 1978 roku. Kontrola nie obejmuje kwot wygranych ani puli dodatkowej.

## Keno

W 217 zgłoszeniach z 18 grudnia występuje zero. W jednym z nich zero powtarza się sześć razy. Wszystkie nadal odpowiadają poprzedniemu raportowi. Dodatkowo wykryto 13 wyników po 19 liczb, bez zer. Dla losowań 25–36 z 26 maja 2008 r. oraz 2354 z 8 czerwca 2008 r. porównano grę, numer, czas i zbiór liczb z odpowiedzią LOTTO OpenAPI `by-date-per-game` oraz archiwum [MultiPasko z maja](https://www.multipasko.pl/wyniki-lotto/keno/36) i [czerwca](https://www.multipasko.pl/wyniki-lotto/keno/2354). Każdy zachowany zestaw jest podzbiorem pełnego wyniku z obu źródeł. Zgodność nie przesądza o niezależności źródeł.

Migracja dodaje wyłącznie oznaczenia do kolejki weryfikacji. Pierwotne liczby pozostają w bazie. Porównanie w panelu jest dostępne tylko przy dopasowaniu do oryginalnego zapisu. Kryterium zatwierdzenia propozycji nadal wymaga dwóch archiwów. Wpisy z 19 liczbami mają potwierdzenie API i jednego archiwum.

## Mini Lotto

Wszystkie 128 wyników do końca 1978 roku mieści się w historycznym zakresie 5 z 49 opisanym w [archiwum Express Lotka](https://statyr.pl/mini-lotto/archiwum). Od 1979 roku w bazie nie znaleziono wyników z liczbą większą od 42. Wszystkie 63 zgłoszenia pozostają oznaczone. Poprzedni raport wskazuje również 22 rozbieżności godzin. Porównując częstości w przyszłości, trzeba rozdzielić całe okresy historyczne, również 65 losowań mieszczących się w obu zakresach.

## Synchronizacja

Porównanie z 18 grudnia objęło 529 wyników. Numery, daty i liczby główne zgadzają się z API. Pakiety z grami powiązanymi mogą zawierać więcej elementów niż numerów losowań. W odpowiedziach dostawcy pole showMorePossible bywa nieobecne. Dla gier częstych aplikacja żąda do 500 wyników i sprawdza totalRows. Po ponad dwugodzinnym pobieraniu tabel wygranych wystąpiły dwa błędy HTTP 401. Po odnowieniu sesji obie synchronizacje zakończyły się powodzeniem. Cron odnawia sesję przed każdym wywołaniem API.
