# Korekta wyników z 14 maja – 16 grudnia 2026 r.

Skrypty dotyczą Lotto, Lotto Plus, Ekstra Pensji i Ekstra Premii. W 620 porównaniach wykryto 83 błędne wyniki i 614 zestawów progów wymagających zmiany. Łącznie 617 rekordów. Zmiany obejmują 2822 istniejące progi oraz 1256 brakujących. Archiwum MBNet potwierdza liczby i daty. Źródłem wartości progów jest LOTTO OpenAPI.

## Powtórzenie porównania

- Pobierz wyłącznie publiczne dane przez `psql -XqAt -v ON_ERROR_STOP=1 -f scripts/draw-repair/baseline.sql > "$DIR/baseline.ndjson"`.
- Umieść w tym samym katalogu archiwa HTML z `https://www.mbnet.com.pl/archiwum/<slug>/2026`. Nazwa pliku odpowiada slugowi gry, np. `lotto-plus`.
- Dla każdej pary zachowaj odpowiedzi LOTTO OpenAPI z `draw-results/by-date-per-game` i `draw-prizes/{gameType}/{drawSystemId}`. Pierwszy plik ma nazwę np. `Lotto7352.json`, drugi `Lotto7352-tiers.json`. Dla drugiej pary użyj prefiksu `EkstraPensja`. Klucza API nie zapisuj w materiale do przeglądu.
- Uruchom `python3 scripts/draw-repair/compare.py "$DIR" > plan.jsonl` i `sha256sum plan.jsonl`. Skrypt dopuszcza powtórzenie identycznej odpowiedzi, odrzuca sprzeczne wyniki i nie zmienia kolejności liczb w poprawnym imporcie bez typu.

## Próba i akceptacja

`DRAW_REPAIR_FIXTURE="$PWD/plan.jsonl" PREDIKTA_TEST_REST=1 bash scripts/test-supabase-migrations.sh` tworzy jednorazową bazę, sprawdza przerwanie migracji, odrzucenie zmienionej próbki, próbę bez zapisu, korektę, ponowienie, cofnięcie i drugą korektę. Każde przeliczenie porównuje częstotliwości obu pul z całą historią w bazie testowej.

Wersja do przeglądu ma SHA-256 `775900b60fbb171818bd44ed2f96e2fe6696aef97010dbafec150a1202a4dda2`. Plik zawiera publiczne liczby i progi. Nie obejmuje 300 odstępstw historycznych, które wymagają odrębnych źródeł. Kontrola częstotliwości puli głównej obejmuje całą historię. Lotto nie ma puli specjalnej, więc kontrola pomija historyczne wartości tej puli w oznaczonych losowaniach 5064 i 5186. Nieoznaczona anomalia zatrzymuje operację.

## Operacja na zatwierdzonej instalacji

Najpierw sprawdź odtwarzalność kopii, zgodność migracji i wdrożenie poprawionego synchronizatora. Zatrzymaj synchronizacje na czas operacji. Po potwierdzeniu dokładnego pliku i celu przez właściciela danych przekaż wyjście `bash scripts/draw-repair/run.sh plan.jsonl apply "$SHA"` do `psql -X -v ON_ERROR_STOP=1` z wybraną bazą. Bez trybu i sumy skrypt generuje próbę z ROLLBACK. Próba wymaga blokad i wykonuje zapisy w transakcji.

Przy rozbieżności przerwij operację. Nie poprawiaj pliku ręcznie. Porównaj stan ponownie. Zweryfikuj losowania 7352, 7353, 3660 i 3674, liczbę oznaczeń oraz raport synchronizacji. Sprawdź również kolejny cykl nocny. W razie konieczności przywrócenia danych użyj trybu `undo` z tym samym plikiem i sumą. Operacja korzysta z kopii przechowywanej w schemacie `draw_repair_private`. Nie zastępuje pełnej kopii bazy.
