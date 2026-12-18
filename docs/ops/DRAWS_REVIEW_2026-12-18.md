# Kontrola 280 losowań historycznych z 18 grudnia 2026

Porównanie obejmuje wszystkie wpisy z oznaczeniem `historical` w dniu kontroli. Nie wykonano aktualizacji danych. Raport CSV z wynikami porównania ma sumę SHA-256 `0ec11092da48f96479d32a09ac8f1b1b3504aa5e72ddea6e7e0df7cb2c0c0cd3`.

## Metoda

Ponownie uruchomiono `scripts/draw-repair/compare-history.py` na zachowanych odpowiedziach LOTTO OpenAPI i archiwach z 17 grudnia. Z zestawu 300 porównań wybrano Mini Lotto i Keno. Dopasowanie do produkcji wymagało zgodności gry, numeru losowania, czasu i obu pul liczb. Każdy identyfikator wystąpił raz. Daty lokalne odczytano w strefie Europe/Warsaw. Źródła zewnętrzne mogą pochodzić ze wspólnego zbioru danych.

## Mini Lotto

Dla wszystkich 63 losowań z lat 1976–1978 liczby i dzień kalendarzowy są zgodne w bazie, API oraz MBNet. Dla 22 wpisów godzina w bazie różni się od API o godzinę. MBNet podaje tylko dzień. Wyniki przekraczają dzisiejszą granicę 42. Do ustalenia pozostają historyczne reguły gry i sposób traktowania prób z różnych okresów. Nie należy zamieniać tych liczb ani włączać ich do statystyk obecnej puli na podstawie samej zgodności archiwów.

## Keno

Dla 217 losowań z lat 2008–2020 zapisane odpowiedzi API potwierdzają liczby z bazy wraz z zerami. Archiwum MultiPasko podaje dla tego samego dnia, czasu i numeru zestawy bez zer. Dla 82 z nich zachowane strony MegaLotto podają te same zestawy co MultiPasko. Dla pozostałych 135 w materiale jest tylko jeden alternatywny zestaw. W 216 wynikach brakuje jednej liczby. Losowanie 623626 zawiera sześć zer. Rozbieżność z API wymaga potwierdzenia u źródła przed korektą.

## Bieżące synchronizacje

W zadaniach Multi Multi i Kaskady o 14.15 zapisano błąd bez numeru losowania. W obu przypadkach ponowienie o 14.26 zapisało wynik. Brak oryginalnego komunikatu dostawcy uniemożliwia ustalenie powodu braku numeru. Pole `retriedDay` w dzienniku nowej wersji oznacza dodatkowe pobranie dnia po wykryciu brakującego numeru. Utrzymujący się brak identyfikatora pozostaje błędem.
