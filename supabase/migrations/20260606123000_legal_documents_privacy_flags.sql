ALTER TABLE public.legal_documents
  DROP CONSTRAINT IF EXISTS legal_documents_document_key_check;

ALTER TABLE public.legal_documents
  ADD CONSTRAINT legal_documents_document_key_check
  CHECK (document_key IN ('terms', 'security_policy', 'privacy_policy'));

ALTER TABLE public.legal_document_acceptances
  DROP CONSTRAINT IF EXISTS legal_document_acceptances_document_key_check;

ALTER TABLE public.legal_document_acceptances
  ADD CONSTRAINT legal_document_acceptances_document_key_check
  CHECK (document_key IN ('terms', 'security_policy', 'privacy_policy'));

ALTER TABLE public.legal_documents
  ADD COLUMN IF NOT EXISTS show_on_auth boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_on_frontpage boolean NOT NULL DEFAULT true;

WITH templates AS (
  SELECT
    'terms'::text AS document_key,
    'Regulamin'::text AS title,
    $md$# Regulamin

> To jest przykładowy szablon. Przed publikacją uzupełnij dane organizacji, opis usług, proces płatności i reklamacji oraz skonsultuj treść z prawnikiem.

## 1. Postanowienia ogólne

1. Niniejszy Regulamin określa zasady korzystania z aplikacji [NAZWA APLIKACJI] dostępnej pod adresem [ADRES WWW].
2. Usługodawcą jest [NAZWA FIRMY] z siedzibą w [ADRES], NIP [NIP], REGON [REGON], e-mail kontaktowy: [EMAIL].
3. Użytkownikiem jest osoba, która korzysta z aplikacji, posiada konto lub podejmuje działania zmierzające do utworzenia konta.
4. Regulamin jest udostępniany nieodpłatnie przed rozpoczęciem korzystania z aplikacji oraz w sposób umożliwiający jego utrwalenie.

## 2. Rodzaj i zakres usług

1. Aplikacja umożliwia użytkownikom korzystanie z funkcji administracyjnych i operacyjnych udostępnionych przez Usługodawcę.
2. Zakres funkcji może obejmować w szczególności zarządzanie kontem, konfigurację ustawień, odbiór powiadomień, rejestrowanie zdarzeń oraz inne moduły włączone przez administratora.
3. Usługodawca może rozwijać aplikację, dodawać nowe funkcje, zmieniać istniejące funkcje albo czasowo ograniczać dostęp do wybranych funkcji z przyczyn technicznych, bezpieczeństwa lub organizacyjnych.

## 3. Konto użytkownika

1. Korzystanie z części funkcji wymaga utworzenia konta.
2. Użytkownik podaje prawdziwe i aktualne dane wymagane w formularzu rejestracji.
3. Użytkownik odpowiada za zachowanie poufności danych logowania oraz za działania wykonane z użyciem jego konta, chyba że działania te wynikają z okoliczności, za które użytkownik nie ponosi odpowiedzialności.
4. Użytkownik powinien niezwłocznie poinformować administratora o podejrzeniu nieuprawnionego dostępu do konta.

## 4. Zasady korzystania z aplikacji

1. Użytkownik zobowiązuje się korzystać z aplikacji zgodnie z prawem, Regulaminem, dobrymi obyczajami oraz przeznaczeniem aplikacji.
2. Zabronione jest dostarczanie treści bezprawnych, naruszanie bezpieczeństwa aplikacji, obchodzenie mechanizmów autoryzacji oraz podejmowanie działań zakłócających działanie systemu.
3. Użytkownik nie powinien udostępniać konta osobom trzecim.
4. Administrator może czasowo zablokować konto, jeżeli jest to konieczne dla ochrony bezpieczeństwa aplikacji, danych lub innych użytkowników.

## 5. Wymagania techniczne

1. Do korzystania z aplikacji wymagane jest urządzenie z dostępem do Internetu, aktualna przeglądarka internetowa oraz aktywne konto e-mail.
2. Dla bezpieczeństwa zaleca się korzystanie z aktualnego systemu operacyjnego, aktualnej przeglądarki oraz unikanie logowania na urządzeniach niezaufanych.

## 6. Przerwy techniczne i dostępność

1. Usługodawca dokłada starań, aby aplikacja była dostępna w sposób ciągły.
2. Dostęp może być czasowo ograniczony z powodu prac serwisowych, awarii, aktualizacji, działań dostawców infrastruktury lub zdarzeń niezależnych od Usługodawcy.
3. O planowanych istotnych przerwach Usługodawca informuje użytkowników w sposób przyjęty w aplikacji, o ile jest to możliwe.

## 7. Reklamacje i kontakt

1. Reklamacje dotyczące działania aplikacji można zgłaszać na adres [EMAIL WSPARCIA].
2. Zgłoszenie powinno zawierać opis problemu, datę wystąpienia oraz dane umożliwiające kontakt z użytkownikiem.
3. Usługodawca rozpatruje reklamacje w terminie [LICZBA] dni od otrzymania kompletnego zgłoszenia, chyba że przepisy prawa wymagają innego terminu.

## 8. Odpowiedzialność

1. Usługodawca odpowiada za świadczenie usług zgodnie z obowiązującymi przepisami prawa.
2. Użytkownik odpowiada za zgodność danych i treści wprowadzanych do aplikacji z prawem oraz za korzystanie z aplikacji zgodnie z nadanymi uprawnieniami.
3. Żadne postanowienie Regulaminu nie ogranicza praw konsumenta ani innych uprawnień, których nie można wyłączyć na mocy prawa.

## 9. Dane osobowe

1. Informacje o przetwarzaniu danych osobowych znajdują się w Polityce prywatności / RODO.
2. Informacje o zasadach bezpieczeństwa korzystania z aplikacji znajdują się w Polityce bezpieczeństwa.

## 10. Zmiany Regulaminu

1. Usługodawca może zmienić Regulamin w przypadku zmiany funkcji aplikacji, przepisów prawa, sposobu świadczenia usług, wymogów bezpieczeństwa lub danych organizacyjnych Usługodawcy.
2. O istotnych zmianach użytkownicy zostaną poinformowani w aplikacji lub drogą elektroniczną.
3. Jeżeli aplikacja wymaga akceptacji nowej wersji Regulaminu, dalsze korzystanie z aplikacji może być uzależnione od jej zatwierdzenia.

## 11. Postanowienia końcowe

1. W sprawach nieuregulowanych Regulaminem stosuje się przepisy prawa polskiego.
2. Aktualna wersja Regulaminu obowiązuje od dnia [DATA].
$md$::text AS content_markdown
  UNION ALL
  SELECT
    'security_policy',
    'Polityka bezpieczeństwa',
    $md$# Polityka bezpieczeństwa

> To jest przykładowy szablon. Dostosuj go do rzeczywistych zabezpieczeń, ról, procedur incydentowych i wymagań organizacji.

## 1. Cel dokumentu

1. Polityka bezpieczeństwa określa podstawowe zasady bezpiecznego korzystania z aplikacji [NAZWA APLIKACJI].
2. Celem dokumentu jest ochrona poufności, integralności i dostępności danych przetwarzanych w aplikacji.
3. Polityka dotyczy użytkowników, administratorów oraz innych osób, którym przyznano dostęp do aplikacji.

## 2. Role i odpowiedzialność

1. Administrator systemu zarządza konfiguracją aplikacji, uprawnieniami, ustawieniami bezpieczeństwa i reakcją na incydenty.
2. Użytkownik odpowiada za bezpieczne korzystanie ze swojego konta, ochronę danych logowania oraz zgłaszanie podejrzanych zdarzeń.
3. Dostęp do funkcji administracyjnych powinien być przyznawany wyłącznie osobom, które potrzebują go do wykonywania swoich zadań.

## 3. Konta i uwierzytelnianie

1. Każdy użytkownik powinien korzystać z indywidualnego konta.
2. Zabronione jest współdzielenie kont i haseł.
3. Hasło powinno być unikalne, trudne do odgadnięcia i nieużywane w innych usługach.
4. Jeżeli aplikacja udostępnia uwierzytelnianie wieloskładnikowe, administratorzy powinni mieć je włączone, a organizacja może wymagać go od wszystkich użytkowników.
5. W przypadku podejrzenia ujawnienia hasła użytkownik powinien niezwłocznie je zmienić i poinformować administratora.

## 4. Uprawnienia i kontrola dostępu

1. Uprawnienia są nadawane zgodnie z zasadą minimalnego dostępu.
2. Administrator regularnie weryfikuje role i uprawnienia użytkowników.
3. Dostęp użytkownika powinien zostać odebrany albo ograniczony, gdy przestaje być potrzebny lub gdy istnieje ryzyko naruszenia bezpieczeństwa.
4. Konta nieaktywne, zawieszone lub usunięte powinny być blokowane zgodnie z procedurą organizacji.

## 5. Bezpieczne korzystanie z aplikacji

1. Użytkownik powinien korzystać z aktualnej przeglądarki i zaufanego urządzenia.
2. Użytkownik powinien upewnić się, że adres strony jest prawidłowy i połączenie jest szyfrowane.
3. Zabronione jest obchodzenie mechanizmów zabezpieczeń, testowanie podatności bez zgody administratora oraz podejmowanie działań mogących zakłócić działanie aplikacji.
4. Dane pobrane z aplikacji powinny być przechowywane wyłącznie w lokalizacjach zatwierdzonych przez organizację.

## 6. Ochrona danych i kopie zapasowe

1. Dane powinny być przetwarzane wyłącznie w zakresie niezbędnym do realizacji zadań.
2. Kopie zapasowe, jeżeli są wykonywane, powinny być chronione przed nieuprawnionym dostępem i okresowo testowane zgodnie z procedurą organizacji.
3. Eksport danych powinien być wykonywany tylko przez osoby uprawnione i tylko w uzasadnionym celu.

## 7. Logi i monitorowanie

1. Aplikacja może rejestrować zdarzenia związane z logowaniem, zmianami ustawień, działaniami administracyjnymi i bezpieczeństwem.
2. Logi służą do diagnostyki, wykrywania nadużyć, rozliczalności działań i obsługi incydentów.
3. Dostęp do logów powinien być ograniczony do osób upoważnionych.

## 8. Incydenty bezpieczeństwa

1. Incydentem może być w szczególności nieuprawniony dostęp, utrata dostępności danych, ujawnienie danych, podejrzenie przejęcia konta albo działanie złośliwego oprogramowania.
2. Użytkownik powinien niezwłocznie zgłaszać incydenty na adres [EMAIL BEZPIECZEŃSTWA].
3. Zgłoszenie powinno zawierać opis zdarzenia, datę, konto lub funkcję, której dotyczy, oraz dostępne dowody, np. zrzuty ekranu lub komunikaty błędów.
4. Administrator analizuje zgłoszenie, ogranicza skutki zdarzenia, dokumentuje działania i podejmuje decyzję o dalszych krokach.

## 9. Naruszenia ochrony danych osobowych

1. Jeżeli incydent może dotyczyć danych osobowych, administrator ocenia ryzyko naruszenia praw lub wolności osób fizycznych.
2. W razie potrzeby administrator stosuje procedury przewidziane w RODO, w tym zgłoszenie naruszenia właściwemu organowi nadzorczemu i zawiadomienie osób, których dane dotyczą.
3. Decyzje i działania związane z naruszeniem powinny być dokumentowane.

## 10. Zmiany Polityki

1. Polityka może być aktualizowana w przypadku zmian technicznych, organizacyjnych, prawnych lub wykrycia nowych ryzyk.
2. Jeżeli aplikacja wymaga akceptacji nowej wersji Polityki, dalsze korzystanie z aplikacji może być uzależnione od jej zatwierdzenia.
3. Aktualna wersja Polityki obowiązuje od dnia [DATA].
$md$::text
  UNION ALL
  SELECT
    'privacy_policy',
    'Polityka prywatności / RODO',
    $md$# Polityka prywatności / RODO

> To jest przykładowy szablon informacji o przetwarzaniu danych. Przed publikacją uzupełnij wszystkie pola, usuń niepasujące cele i podstawy prawne oraz zweryfikuj zgodność z rzeczywistym rejestrem czynności przetwarzania.

## 1. Administrator danych

Administratorem danych osobowych jest [NAZWA FIRMY] z siedzibą w [ADRES], NIP [NIP], REGON [REGON], e-mail: [EMAIL].

## 2. Kontakt w sprawach danych osobowych

W sprawach dotyczących danych osobowych można kontaktować się pod adresem [EMAIL RODO].

Jeżeli wyznaczono Inspektora Ochrony Danych, kontakt do IOD: [EMAIL IOD]. Jeżeli IOD nie został wyznaczony, usuń to zdanie.

## 3. Zakres przetwarzanych danych

W związku z korzystaniem z aplikacji możemy przetwarzać w szczególności:

- dane identyfikacyjne, np. imię i nazwisko,
- dane kontaktowe, np. adres e-mail i numer telefonu,
- dane konta, role, grupy i uprawnienia,
- dane organizacyjne podane w profilu lub ustawieniach,
- dane techniczne i eksploatacyjne, np. adres IP, identyfikatory sesji, logi aktywności, informacje o urządzeniu i przeglądarce,
- treści i dane wprowadzone do aplikacji przez użytkownika, jeżeli funkcje aplikacji to umożliwiają.

## 4. Cele i podstawy prawne przetwarzania

Dane mogą być przetwarzane w następujących celach:

1. Utworzenie i obsługa konta użytkownika oraz świadczenie usług w aplikacji – podstawa: wykonanie umowy lub działania przed jej zawarciem.
2. Zapewnienie bezpieczeństwa aplikacji, wykrywanie nadużyć, prowadzenie logów i rozliczalność działań – podstawa: prawnie uzasadniony interes administratora polegający na ochronie systemu, danych i użytkowników.
3. Obsługa zgłoszeń, reklamacji i kontaktu z użytkownikiem – podstawa: wykonanie umowy, obowiązek prawny lub prawnie uzasadniony interes, zależnie od rodzaju zgłoszenia.
4. Wypełnianie obowiązków prawnych ciążących na administratorze – podstawa: obowiązek prawny.
5. Dochodzenie roszczeń i obrona przed roszczeniami – podstawa: prawnie uzasadniony interes administratora.
6. Wysyłka komunikatów systemowych i administracyjnych – podstawa: wykonanie umowy lub prawnie uzasadniony interes administratora.
7. Działania marketingowe, jeżeli są prowadzone – podstawa: zgoda albo prawnie uzasadniony interes, zgodnie z właściwymi przepisami. Usuń ten punkt, jeżeli marketing nie jest prowadzony.

## 5. Dobrowolność podania danych

Podanie danych może być wymagane do utworzenia konta i korzystania z aplikacji. Brak podania danych wymaganych może uniemożliwić korzystanie z wybranych funkcji.

Jeżeli dane są przetwarzane na podstawie zgody, podanie danych jest dobrowolne, a zgodę można wycofać w dowolnym momencie bez wpływu na zgodność z prawem przetwarzania przed jej wycofaniem.

## 6. Odbiorcy danych

Dane mogą być udostępniane:

- dostawcom hostingu, infrastruktury IT i usług chmurowych,
- dostawcom poczty elektronicznej, systemów powiadomień i narzędzi administracyjnych,
- podmiotom świadczącym usługi wsparcia technicznego, prawnego, księgowego lub audytowego,
- organom publicznym, jeżeli wymagają tego przepisy prawa,
- innym odbiorcom, jeżeli wynika to z funkcji aplikacji lub dyspozycji użytkownika.

## 7. Przekazywanie danych poza EOG

Dane mogą być przekazywane poza Europejski Obszar Gospodarczy tylko wtedy, gdy jest to zgodne z RODO i zastosowano odpowiednie zabezpieczenia, np. decyzję stwierdzającą odpowiedni stopień ochrony albo standardowe klauzule umowne.

Jeżeli nie dochodzi do przekazywania danych poza EOG, wpisz: Dane nie są przekazywane poza Europejski Obszar Gospodarczy.

## 8. Okres przechowywania danych

Dane są przechowywane przez okres niezbędny do realizacji celów przetwarzania, w szczególności:

- przez czas posiadania konta i korzystania z aplikacji,
- przez okres wymagany przepisami prawa,
- przez okres potrzebny do obsługi zgłoszeń, reklamacji i rozliczalności,
- przez okres przedawnienia roszczeń,
- logi bezpieczeństwa przez okres [OKRES RETENCJI LOGÓW],
- dane przetwarzane na podstawie zgody do czasu jej wycofania, chyba że istnieje inna podstawa dalszego przetwarzania.

## 9. Prawa osoby, której dane dotyczą

Osobie, której dane dotyczą, przysługują prawa:

- dostępu do danych,
- sprostowania danych,
- usunięcia danych,
- ograniczenia przetwarzania,
- przenoszenia danych, jeżeli ma zastosowanie,
- sprzeciwu wobec przetwarzania opartego na prawnie uzasadnionym interesie,
- wycofania zgody, jeżeli przetwarzanie odbywa się na podstawie zgody.

Żądania można składać na adres [EMAIL RODO].

## 10. Skarga do organu nadzorczego

Osoba, której dane dotyczą, ma prawo wnieść skargę do Prezesa Urzędu Ochrony Danych Osobowych, jeżeli uważa, że przetwarzanie jej danych narusza przepisy RODO.

## 11. Zautomatyzowane decyzje i profilowanie

Dane nie są wykorzystywane do podejmowania decyzji opartych wyłącznie na zautomatyzowanym przetwarzaniu, w tym profilowaniu, które wywoływałyby skutki prawne lub podobnie istotnie wpływały na użytkownika.

Jeżeli takie mechanizmy występują, opisz ich zasady, znaczenie i przewidywane konsekwencje.

## 12. Pliki cookies i dane techniczne

Aplikacja może wykorzystywać niezbędne pliki cookies lub podobne technologie do utrzymania sesji, bezpieczeństwa logowania, zapamiętania ustawień i prawidłowego działania aplikacji.

Jeżeli aplikacja używa cookies analitycznych, marketingowych lub zewnętrznych narzędzi śledzących, opisz je w tym miejscu oraz wskaż podstawę prawną.

## 13. Zmiany Polityki

Polityka może być aktualizowana w przypadku zmian w aplikacji, celach przetwarzania, dostawcach, przepisach prawa lub środkach bezpieczeństwa.

Jeżeli aplikacja wymaga akceptacji nowej wersji Polityki, dalsze korzystanie z aplikacji może być uzależnione od jej zatwierdzenia.

Aktualna wersja Polityki obowiązuje od dnia [DATA].
$md$::text
)
INSERT INTO public.legal_documents (
  document_key,
  title,
  content_markdown,
  version,
  status,
  is_required,
  show_on_auth,
  show_on_frontpage,
  published_at
)
SELECT
  templates.document_key,
  templates.title,
  templates.content_markdown,
  '1.0.0',
  'published',
  true,
  true,
  true,
  now()
FROM templates
ON CONFLICT DO NOTHING;

WITH templates AS (
  SELECT
    'terms'::text AS document_key,
    $md$# Regulamin

> To jest przykładowy szablon. Przed publikacją uzupełnij dane organizacji, opis usług, proces płatności i reklamacji oraz skonsultuj treść z prawnikiem.

## 1. Postanowienia ogólne

1. Niniejszy Regulamin określa zasady korzystania z aplikacji [NAZWA APLIKACJI] dostępnej pod adresem [ADRES WWW].
2. Usługodawcą jest [NAZWA FIRMY] z siedzibą w [ADRES], NIP [NIP], REGON [REGON], e-mail kontaktowy: [EMAIL].
3. Użytkownikiem jest osoba, która korzysta z aplikacji, posiada konto lub podejmuje działania zmierzające do utworzenia konta.
4. Regulamin jest udostępniany nieodpłatnie przed rozpoczęciem korzystania z aplikacji oraz w sposób umożliwiający jego utrwalenie.

## 2. Rodzaj i zakres usług

1. Aplikacja umożliwia użytkownikom korzystanie z funkcji administracyjnych i operacyjnych udostępnionych przez Usługodawcę.
2. Zakres funkcji może obejmować w szczególności zarządzanie kontem, konfigurację ustawień, odbiór powiadomień, rejestrowanie zdarzeń oraz inne moduły włączone przez administratora.
3. Usługodawca może rozwijać aplikację, dodawać nowe funkcje, zmieniać istniejące funkcje albo czasowo ograniczać dostęp do wybranych funkcji z przyczyn technicznych, bezpieczeństwa lub organizacyjnych.

## 3. Konto użytkownika

1. Korzystanie z części funkcji wymaga utworzenia konta.
2. Użytkownik podaje prawdziwe i aktualne dane wymagane w formularzu rejestracji.
3. Użytkownik odpowiada za zachowanie poufności danych logowania oraz za działania wykonane z użyciem jego konta, chyba że działania te wynikają z okoliczności, za które użytkownik nie ponosi odpowiedzialności.
4. Użytkownik powinien niezwłocznie poinformować administratora o podejrzeniu nieuprawnionego dostępu do konta.

## 4. Zasady korzystania z aplikacji

1. Użytkownik zobowiązuje się korzystać z aplikacji zgodnie z prawem, Regulaminem, dobrymi obyczajami oraz przeznaczeniem aplikacji.
2. Zabronione jest dostarczanie treści bezprawnych, naruszanie bezpieczeństwa aplikacji, obchodzenie mechanizmów autoryzacji oraz podejmowanie działań zakłócających działanie systemu.
3. Użytkownik nie powinien udostępniać konta osobom trzecim.
4. Administrator może czasowo zablokować konto, jeżeli jest to konieczne dla ochrony bezpieczeństwa aplikacji, danych lub innych użytkowników.

## 5. Wymagania techniczne

1. Do korzystania z aplikacji wymagane jest urządzenie z dostępem do Internetu, aktualna przeglądarka internetowa oraz aktywne konto e-mail.
2. Dla bezpieczeństwa zaleca się korzystanie z aktualnego systemu operacyjnego, aktualnej przeglądarki oraz unikanie logowania na urządzeniach niezaufanych.

## 6. Przerwy techniczne i dostępność

1. Usługodawca dokłada starań, aby aplikacja była dostępna w sposób ciągły.
2. Dostęp może być czasowo ograniczony z powodu prac serwisowych, awarii, aktualizacji, działań dostawców infrastruktury lub zdarzeń niezależnych od Usługodawcy.
3. O planowanych istotnych przerwach Usługodawca informuje użytkowników w sposób przyjęty w aplikacji, o ile jest to możliwe.

## 7. Reklamacje i kontakt

1. Reklamacje dotyczące działania aplikacji można zgłaszać na adres [EMAIL WSPARCIA].
2. Zgłoszenie powinno zawierać opis problemu, datę wystąpienia oraz dane umożliwiające kontakt z użytkownikiem.
3. Usługodawca rozpatruje reklamacje w terminie [LICZBA] dni od otrzymania kompletnego zgłoszenia, chyba że przepisy prawa wymagają innego terminu.

## 8. Odpowiedzialność

1. Usługodawca odpowiada za świadczenie usług zgodnie z obowiązującymi przepisami prawa.
2. Użytkownik odpowiada za zgodność danych i treści wprowadzanych do aplikacji z prawem oraz za korzystanie z aplikacji zgodnie z nadanymi uprawnieniami.
3. Żadne postanowienie Regulaminu nie ogranicza praw konsumenta ani innych uprawnień, których nie można wyłączyć na mocy prawa.

## 9. Dane osobowe

1. Informacje o przetwarzaniu danych osobowych znajdują się w Polityce prywatności / RODO.
2. Informacje o zasadach bezpieczeństwa korzystania z aplikacji znajdują się w Polityce bezpieczeństwa.

## 10. Zmiany Regulaminu

1. Usługodawca może zmienić Regulamin w przypadku zmiany funkcji aplikacji, przepisów prawa, sposobu świadczenia usług, wymogów bezpieczeństwa lub danych organizacyjnych Usługodawcy.
2. O istotnych zmianach użytkownicy zostaną poinformowani w aplikacji lub drogą elektroniczną.
3. Jeżeli aplikacja wymaga akceptacji nowej wersji Regulaminu, dalsze korzystanie z aplikacji może być uzależnione od jej zatwierdzenia.

## 11. Postanowienia końcowe

1. W sprawach nieuregulowanych Regulaminem stosuje się przepisy prawa polskiego.
2. Aktualna wersja Regulaminu obowiązuje od dnia [DATA].
$md$::text AS content_markdown
  UNION ALL
  SELECT
    'security_policy',
    $md$# Polityka bezpieczeństwa

> To jest przykładowy szablon. Dostosuj go do rzeczywistych zabezpieczeń, ról, procedur incydentowych i wymagań organizacji.

## 1. Cel dokumentu

1. Polityka bezpieczeństwa określa podstawowe zasady bezpiecznego korzystania z aplikacji [NAZWA APLIKACJI].
2. Celem dokumentu jest ochrona poufności, integralności i dostępności danych przetwarzanych w aplikacji.
3. Polityka dotyczy użytkowników, administratorów oraz innych osób, którym przyznano dostęp do aplikacji.

## 2. Role i odpowiedzialność

1. Administrator systemu zarządza konfiguracją aplikacji, uprawnieniami, ustawieniami bezpieczeństwa i reakcją na incydenty.
2. Użytkownik odpowiada za bezpieczne korzystanie ze swojego konta, ochronę danych logowania oraz zgłaszanie podejrzanych zdarzeń.
3. Dostęp do funkcji administracyjnych powinien być przyznawany wyłącznie osobom, które potrzebują go do wykonywania swoich zadań.

## 3. Konta i uwierzytelnianie

1. Każdy użytkownik powinien korzystać z indywidualnego konta.
2. Zabronione jest współdzielenie kont i haseł.
3. Hasło powinno być unikalne, trudne do odgadnięcia i nieużywane w innych usługach.
4. Jeżeli aplikacja udostępnia uwierzytelnianie wieloskładnikowe, administratorzy powinni mieć je włączone, a organizacja może wymagać go od wszystkich użytkowników.
5. W przypadku podejrzenia ujawnienia hasła użytkownik powinien niezwłocznie je zmienić i poinformować administratora.

## 4. Uprawnienia i kontrola dostępu

1. Uprawnienia są nadawane zgodnie z zasadą minimalnego dostępu.
2. Administrator regularnie weryfikuje role i uprawnienia użytkowników.
3. Dostęp użytkownika powinien zostać odebrany albo ograniczony, gdy przestaje być potrzebny lub gdy istnieje ryzyko naruszenia bezpieczeństwa.
4. Konta nieaktywne, zawieszone lub usunięte powinny być blokowane zgodnie z procedurą organizacji.

## 5. Bezpieczne korzystanie z aplikacji

1. Użytkownik powinien korzystać z aktualnej przeglądarki i zaufanego urządzenia.
2. Użytkownik powinien upewnić się, że adres strony jest prawidłowy i połączenie jest szyfrowane.
3. Zabronione jest obchodzenie mechanizmów zabezpieczeń, testowanie podatności bez zgody administratora oraz podejmowanie działań mogących zakłócić działanie aplikacji.
4. Dane pobrane z aplikacji powinny być przechowywane wyłącznie w lokalizacjach zatwierdzonych przez organizację.

## 6. Ochrona danych i kopie zapasowe

1. Dane powinny być przetwarzane wyłącznie w zakresie niezbędnym do realizacji zadań.
2. Kopie zapasowe, jeżeli są wykonywane, powinny być chronione przed nieuprawnionym dostępem i okresowo testowane zgodnie z procedurą organizacji.
3. Eksport danych powinien być wykonywany tylko przez osoby uprawnione i tylko w uzasadnionym celu.

## 7. Logi i monitorowanie

1. Aplikacja może rejestrować zdarzenia związane z logowaniem, zmianami ustawień, działaniami administracyjnymi i bezpieczeństwem.
2. Logi służą do diagnostyki, wykrywania nadużyć, rozliczalności działań i obsługi incydentów.
3. Dostęp do logów powinien być ograniczony do osób upoważnionych.

## 8. Incydenty bezpieczeństwa

1. Incydentem może być w szczególności nieuprawniony dostęp, utrata dostępności danych, ujawnienie danych, podejrzenie przejęcia konta albo działanie złośliwego oprogramowania.
2. Użytkownik powinien niezwłocznie zgłaszać incydenty na adres [EMAIL BEZPIECZEŃSTWA].
3. Zgłoszenie powinno zawierać opis zdarzenia, datę, konto lub funkcję, której dotyczy, oraz dostępne dowody, np. zrzuty ekranu lub komunikaty błędów.
4. Administrator analizuje zgłoszenie, ogranicza skutki zdarzenia, dokumentuje działania i podejmuje decyzję o dalszych krokach.

## 9. Naruszenia ochrony danych osobowych

1. Jeżeli incydent może dotyczyć danych osobowych, administrator ocenia ryzyko naruszenia praw lub wolności osób fizycznych.
2. W razie potrzeby administrator stosuje procedury przewidziane w RODO, w tym zgłoszenie naruszenia właściwemu organowi nadzorczemu i zawiadomienie osób, których dane dotyczą.
3. Decyzje i działania związane z naruszeniem powinny być dokumentowane.

## 10. Zmiany Polityki

1. Polityka może być aktualizowana w przypadku zmian technicznych, organizacyjnych, prawnych lub wykrycia nowych ryzyk.
2. Jeżeli aplikacja wymaga akceptacji nowej wersji Polityki, dalsze korzystanie z aplikacji może być uzależnione od jej zatwierdzenia.
3. Aktualna wersja Polityki obowiązuje od dnia [DATA].
$md$::text
  UNION ALL
  SELECT
    'privacy_policy',
    $md$# Polityka prywatności / RODO

> To jest przykładowy szablon informacji o przetwarzaniu danych. Przed publikacją uzupełnij wszystkie pola, usuń niepasujące cele i podstawy prawne oraz zweryfikuj zgodność z rzeczywistym rejestrem czynności przetwarzania.

## 1. Administrator danych

Administratorem danych osobowych jest [NAZWA FIRMY] z siedzibą w [ADRES], NIP [NIP], REGON [REGON], e-mail: [EMAIL].

## 2. Kontakt w sprawach danych osobowych

W sprawach dotyczących danych osobowych można kontaktować się pod adresem [EMAIL RODO].

Jeżeli wyznaczono Inspektora Ochrony Danych, kontakt do IOD: [EMAIL IOD]. Jeżeli IOD nie został wyznaczony, usuń to zdanie.

## 3. Zakres przetwarzanych danych

W związku z korzystaniem z aplikacji możemy przetwarzać w szczególności:

- dane identyfikacyjne, np. imię i nazwisko,
- dane kontaktowe, np. adres e-mail i numer telefonu,
- dane konta, role, grupy i uprawnienia,
- dane organizacyjne podane w profilu lub ustawieniach,
- dane techniczne i eksploatacyjne, np. adres IP, identyfikatory sesji, logi aktywności, informacje o urządzeniu i przeglądarce,
- treści i dane wprowadzone do aplikacji przez użytkownika, jeżeli funkcje aplikacji to umożliwiają.

## 4. Cele i podstawy prawne przetwarzania

Dane mogą być przetwarzane w następujących celach:

1. Utworzenie i obsługa konta użytkownika oraz świadczenie usług w aplikacji – podstawa: wykonanie umowy lub działania przed jej zawarciem.
2. Zapewnienie bezpieczeństwa aplikacji, wykrywanie nadużyć, prowadzenie logów i rozliczalność działań – podstawa: prawnie uzasadniony interes administratora polegający na ochronie systemu, danych i użytkowników.
3. Obsługa zgłoszeń, reklamacji i kontaktu z użytkownikiem – podstawa: wykonanie umowy, obowiązek prawny lub prawnie uzasadniony interes, zależnie od rodzaju zgłoszenia.
4. Wypełnianie obowiązków prawnych ciążących na administratorze – podstawa: obowiązek prawny.
5. Dochodzenie roszczeń i obrona przed roszczeniami – podstawa: prawnie uzasadniony interes administratora.
6. Wysyłka komunikatów systemowych i administracyjnych – podstawa: wykonanie umowy lub prawnie uzasadniony interes administratora.
7. Działania marketingowe, jeżeli są prowadzone – podstawa: zgoda albo prawnie uzasadniony interes, zgodnie z właściwymi przepisami. Usuń ten punkt, jeżeli marketing nie jest prowadzony.

## 5. Dobrowolność podania danych

Podanie danych może być wymagane do utworzenia konta i korzystania z aplikacji. Brak podania danych wymaganych może uniemożliwić korzystanie z wybranych funkcji.

Jeżeli dane są przetwarzane na podstawie zgody, podanie danych jest dobrowolne, a zgodę można wycofać w dowolnym momencie bez wpływu na zgodność z prawem przetwarzania przed jej wycofaniem.

## 6. Odbiorcy danych

Dane mogą być udostępniane:

- dostawcom hostingu, infrastruktury IT i usług chmurowych,
- dostawcom poczty elektronicznej, systemów powiadomień i narzędzi administracyjnych,
- podmiotom świadczącym usługi wsparcia technicznego, prawnego, księgowego lub audytowego,
- organom publicznym, jeżeli wymagają tego przepisy prawa,
- innym odbiorcom, jeżeli wynika to z funkcji aplikacji lub dyspozycji użytkownika.

## 7. Przekazywanie danych poza EOG

Dane mogą być przekazywane poza Europejski Obszar Gospodarczy tylko wtedy, gdy jest to zgodne z RODO i zastosowano odpowiednie zabezpieczenia, np. decyzję stwierdzającą odpowiedni stopień ochrony albo standardowe klauzule umowne.

Jeżeli nie dochodzi do przekazywania danych poza EOG, wpisz: Dane nie są przekazywane poza Europejski Obszar Gospodarczy.

## 8. Okres przechowywania danych

Dane są przechowywane przez okres niezbędny do realizacji celów przetwarzania, w szczególności:

- przez czas posiadania konta i korzystania z aplikacji,
- przez okres wymagany przepisami prawa,
- przez okres potrzebny do obsługi zgłoszeń, reklamacji i rozliczalności,
- przez okres przedawnienia roszczeń,
- logi bezpieczeństwa przez okres [OKRES RETENCJI LOGÓW],
- dane przetwarzane na podstawie zgody do czasu jej wycofania, chyba że istnieje inna podstawa dalszego przetwarzania.

## 9. Prawa osoby, której dane dotyczą

Osobie, której dane dotyczą, przysługują prawa:

- dostępu do danych,
- sprostowania danych,
- usunięcia danych,
- ograniczenia przetwarzania,
- przenoszenia danych, jeżeli ma zastosowanie,
- sprzeciwu wobec przetwarzania opartego na prawnie uzasadnionym interesie,
- wycofania zgody, jeżeli przetwarzanie odbywa się na podstawie zgody.

Żądania można składać na adres [EMAIL RODO].

## 10. Skarga do organu nadzorczego

Osoba, której dane dotyczą, ma prawo wnieść skargę do Prezesa Urzędu Ochrony Danych Osobowych, jeżeli uważa, że przetwarzanie jej danych narusza przepisy RODO.

## 11. Zautomatyzowane decyzje i profilowanie

Dane nie są wykorzystywane do podejmowania decyzji opartych wyłącznie na zautomatyzowanym przetwarzaniu, w tym profilowaniu, które wywoływałyby skutki prawne lub podobnie istotnie wpływały na użytkownika.

Jeżeli takie mechanizmy występują, opisz ich zasady, znaczenie i przewidywane konsekwencje.

## 12. Pliki cookies i dane techniczne

Aplikacja może wykorzystywać niezbędne pliki cookies lub podobne technologie do utrzymania sesji, bezpieczeństwa logowania, zapamiętania ustawień i prawidłowego działania aplikacji.

Jeżeli aplikacja używa cookies analitycznych, marketingowych lub zewnętrznych narzędzi śledzących, opisz je w tym miejscu oraz wskaż podstawę prawną.

## 13. Zmiany Polityki

Polityka może być aktualizowana w przypadku zmian w aplikacji, celach przetwarzania, dostawcach, przepisach prawa lub środkach bezpieczeństwa.

Jeżeli aplikacja wymaga akceptacji nowej wersji Polityki, dalsze korzystanie z aplikacji może być uzależnione od jej zatwierdzenia.

Aktualna wersja Polityki obowiązuje od dnia [DATA].
$md$::text
)
UPDATE public.legal_documents target
SET
  content_markdown = templates.content_markdown,
  show_on_auth = true,
  show_on_frontpage = true,
  updated_at = now()
FROM templates
WHERE target.document_key = templates.document_key
  AND target.status = 'published'
  AND target.version = '1.0.0'
  AND target.content_markdown LIKE '%nie została jeszcze skonfigurowana%';
