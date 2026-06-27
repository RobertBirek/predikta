# UX_UI_GUIDELINES.md

## Cel

Zapewnić spójny, skalowalny i przewidywalny UX dla Predikty.

## Zasada nadrzędna

Jeśli projekt ma już ustalony wygląd, układ, routing i flow — są one chronione. Zmiany należy wprowadzać lokalnie i komponentowo, bez nieuzgodnionej przebudowy.

## Charakter interfejsu

- profesjonalny,
- nowoczesny,
- data-dense (analityczny),
- dark-first,
- polskojęzyczny.

## Zasada neutralności wizualnej

- nie używamy logo, kolorystyki ani identyfikacji wizualnej operatorów gier,
- nie używamy nazw marek jako struktury nawigacji,
- kolorystyka i design nie sugerują afiliacji z żadnym podmiotem trzecim.

## Zakres odpowiedzialności UI/UX

- layout
- routing
- nawigację
- strukturę stron
- układ sekcji
- wizualny standard komponentów
- ogólną kompozycję dashboardów i settings

## Czego nie zmieniamy bez zgody

- sidebar
- breadcrumbs
- page layout
- nazwy ekranów
- kolejność sekcji
- design system
- spacing
- typografia
- kolorystyka
- flow użytkownika

## Kontrakt reusable infrastructure

Każdy nowy moduł powinien używać:

- PageHeader
- DataTable
- ConfirmDialog
- PermissionGate
- StatusBadge
- EmptyState
- LoadingState
- ErrorState

## Struktura strony

Każda strona wewnętrzna powinna mieć:

- tytuł,
- opis celu strony,
- breadcrumbs,
- toolbar z głównymi akcjami,
- obszar główny,
- stany loading / empty / error.

## Nawigacja

- lewy sidebar z grupami modułów,
- możliwość zwijania sidebara,
- breadcrumbs na stronach wewnętrznych,
- command menu / Ctrl+K,
- wyraźny podział user area i admin area.

## Tabele

Wspólny standard:

- search
- filters
- sort
- pagination
- bulk actions
- status badges
- row actions
- przejście do szczegółów

## Formularze

- sekcje logicznie pogrupowane,
- jasne etykiety po polsku,
- helper text przy polach krytycznych,
- inline validation,
- przewidywalny układ przycisków.

## Akcje krytyczne

Akcje takie jak:

- usunięcie użytkownika,
- zmiana statusu użytkownika,
- zmiana ról,
- zmiana permissions,
- zmiana auth providers,
- zmiana SMTP,
- włączenie maintenance mode,
- aktywacja motywu,
- test dispatch webhooka

muszą mieć:

- confirm dialog,
- opis skutku,
- success/error feedback.

## Statusy

Ujednolicony wzorzec badge:

- active
- inactive
- suspended
- invited
- deleted
- maintenance on/off
- webhook success/failure
- notification read/unread

## Branding i theming

- wszystkie kolory przez CSS variables,
- brak hardcoded kolorów,
- aktywny theme wpływa globalnie,
- logotypy i favicon są elementem konfiguracji,
- komponenty wspierają light/dark/system.

## Dostępność

- focus states,
- kontrast,
- obsługa klawiatury,
- jasna hierarchia nagłówków,
- aria tam, gdzie potrzebne.

## Domain Modules

Nowe moduły biznesowe projektujemy jako `domains/<domain-key>`.

Każdy moduł domenowy powinien:

- mieć neutralne nazwy tras, ekranów i sekcji,
- nie używać logo, kolorystyki ani identyfikacji wizualnej operatorów,
- nazwy własne gier (Lotto, Eurojackpot, Mini Lotto itp.) mogą być używane w treści UI, menu wyboru gry i etykietach danych — art. 156 p.w.p. (uczciwy użytek),
- zachowywać analityczny, data-dense charakter Predikty,
- używać wspólnego zestawu komponentów z reusable infrastructure.

## Compliance Shell

Elementy obowiązkowe w każdym module domenowym:

- **Stopka aplikacji** z linkami: regulamin, polityka prywatności, polityka cookies, kontakt, informacja o odpowiedzialnej grze.
- **Klauzula braku powiązania** z operatorami, jeśli wyświetlane są nazwy gier.
- **Bramka 18+** na wejściu do obszarów związanych z grami liczbowymi.
- **Disclaimer** przy każdym generatorze i AI explanation.
- **Consent banner cookies** z równą widocznością opcji akceptacji i odrzucenia.
- **Dostęp do usunięcia konta** i eksportu danych w profilu użytkownika.
