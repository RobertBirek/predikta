## Cel dokumentu
Zapewnić spójny, skalowalny i bezpieczny UX dla Core Admin Panel.

## Charakter interfejsu
- profesjonalny
- czytelny
- spokojny wizualnie
- nowoczesny
- enterprise-light
- polskojęzyczny

## Zasady nadrzędne
- użytkownik zawsze powinien wiedzieć, gdzie jest,
- administrator powinien rozumieć skutki swoich działań,
- podobne zadania powinny wyglądać podobnie,
- krytyczne akcje powinny być trudne do wykonania przypadkiem,
- nowe moduły powinny dać się zbudować na tym samym wzorcu.

## Kontrakt reusable infrastructure
Każdy nowy moduł admina powinien używać, o ile to uzasadnione:
- PageHeader
- DataTable
- ConfirmDialog
- PermissionGate
- StatusBadge
- EmptyState
- LoadingState
- ErrorState

## Struktura strony
Każda strona wewnętrzna powinna zawierać:
- tytuł,
- krótki opis,
- breadcrumbs,
- toolbar z główną akcją i akcjami pomocniczymi,
- główny obszar treści,
- jawne stany loading/empty/error.

## Nawigacja
- lewy sidebar z logicznymi grupami modułów,
- możliwość zwijania sidebara,
- breadcrumbs na każdej stronie wewnętrznej,
- command menu / Ctrl+K,
- czytelne oddzielenie strefy user i admin,
- ukrywanie modułów bez dostępu zamiast prowadzenia do dead-endów.

## Tabele
Wspólny standard dla list administracyjnych:
- wyszukiwarka,
- filtry,
- sortowanie,
- paginacja,
- bulk actions,
- badge statusów,
- czytelne akcje w wierszu,
- możliwość wejścia do szczegółów.

## Oczekiwany efekt
Interfejs powinien wyglądać jak dojrzały panel administracyjny, który da się skalować na kolejne moduły bez utraty spójności.
