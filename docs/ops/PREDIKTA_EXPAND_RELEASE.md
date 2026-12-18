# Zgodne wstecz rozszerzenia schematu

## Wybór procedury

Użyj trybu `expand-api` dla samego rozszerzenia lub rozszerzenia z API. Tryb `expand-app` obejmuje też WWW. Oba budują API z nową historią migracji potrzebną do kopii zapasowych. Pliki dodawaj po ostatniej wersji, z rosnącymi, niepowtarzalnymi znacznikami czasu. Przykładowy plik `supabase/migrations/20270115120000_expand_note.sql` dla przykładowej tabeli zawiera jedno polecenie.

```sql
ALTER TABLE public.orders ADD COLUMN note text;
```

Dopuszczalne typy to `text`, `boolean`, `integer`, `bigint`, `uuid`, `date` i `timestamptz`. Zachowaj wielkość liter jak w przykładzie. Nazwy tabel i kolumn zaczynaj małą literą, używaj małych liter ASCII, cyfr i podkreśleń. Obowiązuje limit 63 znaków. Pomiń komentarze, wartości domyślne i ograniczenia. Tabela musi być zwykłą tabelą w schemacie public bez partycji ani tabel potomnych.

Sprawdź widoczność nowej kolumny dla ról PostgREST, zapytania `SELECT *`, funkcje zwracające wiersze i zapis przez poprzednie API. Aplikacja musi wystartować przed dodaniem kolumny i obsłużyć NULL. Uzupełnianie danych, indeksy, ograniczenia i usuwanie kolumn planuj osobno. Migracje bez oznaczenia `_expand_` nadal wymagają pełnej procedury. Połączenie rozszerzenia ze zmianą wymagającą pełnego wdrożenia zatrzymuje publikację.

## Kontrole

Uruchom `python3 -B scripts/test-operations.py` i `bash scripts/test-postgres.sh`. Drugie polecenie wymaga lokalnego obrazu postgres:16-alpine lub zweryfikowanego identyfikatora w PREDIKTA_TEST_POSTGRES_IMAGE_ID. Sprawdź tryb przez `python3 -B deploy/scripts/lib/web_release.py scope SHA_AKTYWNEJ_WERSJI HEAD`. Za punkt odniesienia przyjmij nowszą rewizję API i WWW.

Przed wydaniem sprawdź ostatnią poprawną kopię. Wybierz okno poza harmonogramem kopii i wstrzymaj ręczne operacje odtwarzania oraz backupu do potwierdzenia API. Kontrola aktywnych procesów pg_dump i pg_restore jest chwilowa. Wykonanie zrzutu między zatwierdzeniem SQL a przełączeniem API grozi rozbieżnością historii w archiwum.

## Wykonanie i awaria

1. Skrypt porównuje pliki z manifestem aktywnego API i sprawdza rejestr bazy. Dopuszcza brak sumy w bazie tylko do znacznika `20261216130000` włącznie, gdy plik ma zgodną sumę w manifeście. Nie odtwarza brakujących historycznych sum.
2. Po sprawdzeniu gotowości tymczasowego API wszystkie kolumny i wpisy rejestru trafiają do jednej transakcji. Blokada tabeli korzysta z NOWAIT. Pozostałe blokady mają limit 500 ms, a blok poleceń 5 s. Zatwierdzenie powiadamia PostgREST o zmianie schematu.
3. Konflikt blokady lub niezgodność sum zatrzymuje wdrożenie. Sprawdź aktywne zadania i manifesty, zachowaj dziennik. Nie wymuszaj pełnego uruchomienia stosu.
4. Po błędzie aplikacji zatwierdzone kolumny pozostają w bazie. Przywracane są poprzednie wersje aplikacji. Ponów wydanie z identycznymi plikami migracji. Procedura sprawdza typ i opcjonalność istniejących kolumn oraz sumy w rejestrze. Unikaj kopii ze starego API do czasu uzgodnienia wersji.
