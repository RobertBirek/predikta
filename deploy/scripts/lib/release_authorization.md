# PRED-025 • Jednorazowe zużycie w DEV

Materiał EXEC dla ARCH i COORD, ADR-009 §§6–8. Stan po przeglądzie tekstu, bez uruchomień.
G1 RO D 8037cdeb8045c0f0ce179fb56d1503101bfdb3f5, drzewo 455a136a70f839059da17bcebdc53b3280312064.
Rewizję mechanizmu A identyfikuje zestaw sum trzech plików przekazany w Trilium.
Wydanie przykładowe ma osobne SHA a×40 i drzewo b×40, active C, previous B.
Żadna z tych wartości nie opisuje stanu instancji.

## Kontrakt kontrolera

Tylko kontroler w laboratorium tworzy parę pustych plików przez wyłączne utworzenie
i zakłada tabele REGISTRY oraz COUNTER, z jednym meta(id,1) na plik.
Przykłady create, issue, sample są w module testów. Lab zawiera dwie osobne,
stałe ścieżki bezpośrednio w /lab i oczekiwane ID. Ani paczka, ani CI nie wybierają
pliku, ID rejestru, wzorca, zegara, odczytów, punktów kontrolnych ani uzgodnienia.
Po niepełnym przygotowaniu pary przerwać próbę. Każde otwarcie sprawdza
dokładny schemat i tożsamość. Ocena używa tylko mode=ro lub rw, bez tworzenia.
Przyjęto domyślne dla świeżych baz SQLite dzienniki wycofania, temp_store MEMORY,
trusted_schema OFF, BEGIN IMMEDIATE dla pisarza, oczekiwanie SQLite do 250 ms
na blokadę. Jedno podejście aplikacji, bez pętli ponawiania. SQLite szereguje
pisarzy całego pliku, nawet dla różnych celów. Nie ma gwarancji sprawiedliwości.

Kontroler przed próbą przygotowuje niezależny wzorzec 024. issue zapisuje ID,
wersję, próbę, operację, cel, generacje i SHA-256 typowanego wzorca. Zapis
receipts z pustym fence jest osobnym dowodem początkowym. Wzorzec obejmuje
Intent z operatorem, rolą, ważnością, Package, skrót dokładnych bajtów manifestu,
oczekiwane zasoby i oba odczyty, plan i obserwacje historii, prior, dane zaufania
i wszystkie pozostałe pola 024 poza trzema odczytami now. Mapy sortowane po
kluczach, typy rozdzielone, bytes związane przez SHA-256, UTC z mikrosekundami.
Surowych manifestów nie zapisujemy. W testach wzorzec i obserwacje powstają
osobno z syntetycznych stałych G1. Niezależny skrypt COORD ma własne dane.

verify_ci(event) przekazuje tylko kanał ci do 024. consume(lab, key, read)
jest osobną ścieżką kontrolera operatora. read() daje za każdym razem Sample
z pełną kopertą operatora 024, ID próby, bazową generacją celu, generacją
dowodów, observed, now, źródłem controller, wersją 1 i continuous=True.
W jednym odczycie wszystkie trzy now są równe. Przyjęty limit wieku w DEV
wynosi 1 s włącznie, observed nie wyprzedza now. Oba czasy niemalejące,
okno [valid_from, valid_until). Kontroler monotonnie zwiększa odpowiednią
generację w targets przy każdej zmianie, także po przywróceniu wartości.
Każdą zmianę zewnętrzną szereguje przez ten sam rejestr. Samo porównanie obrazów
nie wykryje pominiętej zmiany. Zajęcie zwiększa generation o jeden względem
bazy Sample, zwolnienie o kolejny jeden. Zmiana evidence unieważnia stary wzorzec.
Cofnięcie przez ustawienie revoked=1 jest ostateczne. Dowód UNUSED w kopercie
024 opisuje zgodę wejściową. Po zajęciu wyłącznie rejestr określa zużycie.

## Stany i przerwania

1. PRE odczytuje UNUSED i wolny cel. Prawdziwe 024 wywołuje 021, 022, 023 i 021.
   Po zamknięciu odczytu następuje ready. Brak zapisu po samej ocenie.
2. DECIDE ponownie odczytuje w transakcji zgodę i cel, ocenia drugi komplet
   przez 024, porównuje wynik, sprawdza historię i licznik. Trzeci odczyt
   potwierdza wiązanie, zegar, generacje i ciągłość przed zapisem. Warunkowe
   UNUSED → CONSUMED, zajęcie wolnego celu przez attempt, zwiększenie fence,
   unikalna próba CLAIMED i audyt mają wspólny commit. Konflikt cofa całość.
   before_commit wypada po audycie. COMMIT bez odpowiedzi wymaga ponownego
   odczytu przez kontrolera. after_commit jest przed odpowiedzią i atrapą.
3. GUARD pod nową blokadą pisarza sprawdza tego samego właściciela, fence,
   stan CONSUMED, audyt, generacje, cofnięcie, dowody i czas. Czwarty odczyt
   przechodzi 024, piąty jeszcze raz sprawdza wiązanie i ważność tuż przed
   atrapą. MOCK ustawia fence pustego pokwitowania w osobnej transakcji.
   Licznik celu to liczba niepustych pokwitowań. after_mock następuje po ich
   zatwierdzeniu. FINISH zapisuje DONE, zwalnia wyłącznie zgodne zajęcie i
   zapisuje audyt. Wynik CONSUMED_DEV potwierdza zużycie w modelu. Brak tokenu.
4. Odmowa zwraca STOP, etap i ograniczony powód. Stan i liczniki ustala kontroler
   przez ponowny odczyt, przy niedostępności oznacza je jako nieznane. Audyt
   obejmuje przejścia trwałe, liczbę użyć konkretnej zgody 0 albo 1, licznik
   atrapy dla celu i rzeczywiste skutki 0. Odmowy bez zapisu trafiają do logu
   kontrolera. Błąd audytu końca pozostawia CLAIMED nawet po przyroście atrapy.
5. Po przerwaniu zatrzymać wykonawców i zachować oba pliki z dziennikami.
   Nie ponawiać, również po utracie odpowiedzi. CLAIMED pozostaje zajęte bez
   limitu czasu. UNKNOWN opisuje wynik odczytu, bez deklaracji trwałego zapisu.
   Tylko kontroler po potwierdzeniu zakończenia procesów może osobno wywołać
   reconcile(lab, key, now, quiescent=True). Sprawdza poprzednie rozstrzygnięcia,
   zajęcie, audyt i niezależny zapis. Puste, zgodne pokwitowanie i licznik bez
   zmiany dają EXCLUDED. Właściwy fence i wzrost o jeden dają CONFIRMED.
   Oba kończą starą próbę z decyzją STOP i zwalniają cel bez przywrócenia zgody.
   Brak wiersza, rozbieżność lub błąd daje UNKNOWN, bez automatycznego zwolnienia.
   Po niepewnym zatwierdzeniu ponownie ustalić fakty. Nowa próba wymaga
   wyjaśnienia, nowego ID, nowej zgody i aktualnych generacji. Po awarii przed
   zatwierdzeniem nie ma trwałego śladu próby, więc jej wycofanie z obiegu
   należy do kontrolera. Żaden scenariusz nie odwraca migracji.

## Macierz oczekiwań przed próbami

Stan w logu to (zużycia celu, właściciel, fence, atrapy celu, fazy audytu).
E = (0, brak, 0, 0, pusto), D = (1, brak, 1, 1, CLAIMED/DONE),
H(n) = (1, try1, 1, n, CLAIMED). Rzeczywiste skutki zawsze 0.

| Grupa | Próba i oczekiwanie |
|---|---|
| A01 | CI najwyżej VERIFY_ONLY. Braki, podrobione wyniki, rola, skrót → E. Dodatnia kontrola przez trzy pełne oceny → D. |
| A02 | Pojedyncze pola Sample, Intent, Package, Evidence, kit i expected, typy, bajty, zmiana i powrót z nową generacją → E. Zmiana dowodów po commit → H(0). |
| A03 | Początek i koniec minus 1 µs → D. Poza oknem, cofnięcie czasu, stare dane, cofnięcie zgody przed zapisem → E. Wygaśnięcie lub cofnięcie po nim → H(0). |
| A04 | D w pierwszym procesie, drugi proces STOP i nadal D. Ponowne ID zgody lub próby odrzucone. |
| A05 | Dwa fork, osobne cwd i połączenia, oba gotowe po PRE. Potoki zwalniają A do końca przed B, B przed A lub oba bez oczekiwania na wynik. 10 świeżych par na wariant. Jeden sukces i jeden STOP, E → D. |
| A06 | Zwycięzca czeka po commit. UPGRADE, RECOVER i ROLLBACK z innymi zgodami → OCCUPIED. Drugi cel osiąga D. Obcy właściciel i stary numer nie zwalniają zajęcia. Nowa zgoda dochodzi do fence 2. |
| A07 | Własne dziecko kończy się przez os._exit(73) odpowiednio before_commit → E, after_commit → H(0), after_mock → H(1). Odczyt po zakończeniu i blokada ponowienia po zużyciu. |
| A08 | Brak pliku, tożsamość, schemat, stan, busy, RO, błąd audytu decyzji → brak nowego użycia. Utrata odpowiedzi → H(0), błąd audytu końca → H(1). Kontrola znacznika i pełnego audytu. |
| A09 | EXCLUDED, CONFIRMED, UNKNOWN. Brak i niezgodność dowodu utrzymują blokadę. Nowa zgoda po wyjaśnieniu. RECOVER i ROLLBACK osobno z właściwym prior, full, COMPLETE oraz błędami prior, zakresu i historii. |
| A10 | COORD wykonuje całą listę dwukrotnie na świeżym stanie. W każdym przebiegu 11 metod A i 129/129 G1 z I01–I12 oraz osobny skrypt COORD obejmujący grupy, wyścig i restart. |

## Podział dla COORD

Poniżej selektory w składni CLI unittest. Wyłącznie w zakwalifikowanym
laboratorium przez kontroler COORD. Przy -I samo -m nie dodaje /case.
Kontroler po sprawdzeniu izolacji i dodaniu /case do sys.path oraz przejściu
do /lab przekazuje argumenty po unittest do unittest.main(module=None,
argv=["unittest", "-v", nazwa]). Osobna świeża próba dla każdego wiersza.
Nie uruchamiać poleceń bezpośrednio na hoście.

```text
python3.12 -IBS -m unittest -v test_release_authorization.Authorization.test_A01
python3.12 -IBS -m unittest -v test_release_authorization.Authorization.test_A02
python3.12 -IBS -m unittest -v test_release_authorization.Authorization.test_A03
python3.12 -IBS -m unittest -v test_release_authorization.Authorization.test_A04
python3.12 -IBS -m unittest -v test_release_authorization.Authorization.test_A05_AB
python3.12 -IBS -m unittest -v test_release_authorization.Authorization.test_A05_BA
python3.12 -IBS -m unittest -v test_release_authorization.Authorization.test_A05_both
python3.12 -IBS -m unittest -v test_release_authorization.Authorization.test_A06
python3.12 -IBS -m unittest -v test_release_authorization.Authorization.test_A07
python3.12 -IBS -m unittest -v test_release_authorization.Authorization.test_A08
python3.12 -IBS -m unittest -v test_release_authorization.Authorization.test_A09
python3.12 -IBS -m unittest -v test_migration_history
python3.12 -IBS -m unittest -v test_release_policy
python3.12 -IBS -m unittest -v test_release_preflight
python3.12 -IBS -m unittest -v test_release_review
```

COORD przed wykonaniem sprawdza 12+3 źródła, limity, izolację i plan.
Zachować oba logi, ślad procesów, bariery, stany, liczniki i wyniki niezależne.
Przy §8 STOP zachować dowody dla ARCH i OWNER. Wycofanie przez odłączenie
prototypu bez usuwania historii. Brak podstaw do wniosków o awarii zasilania,
utracie lub cofnięciu plików, wielu hostach, autentyczności operatora, źródła
generacji i zegara, odcięciu starej ścieżki czy jednokrotności zewnętrznego
skutku. Model ufa kontrolerowi, izolacji i niepodmienności plików. Bez usług,
rzeczywistego CI i wdrożeń. PRED-013/014 STOP, T2/T3 otwarte. Produkcja NO-GO.
