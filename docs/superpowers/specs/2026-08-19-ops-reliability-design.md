# Pakiet niezawodności operacyjnej

**Data:** 2026-08-19  
**Status:** do weryfikacji

## Cel

Pakiet potwierdza, że Predikta tworzy świeże backupy lokalne i off-site, a kopię z S3 można odtworzyć do odizolowanej bazy testowej. Błędy trafiają do istniejącego `STACK_HEALTH_ALERT_URL`.

Pakiet nie odtwarza danych do produkcyjnej bazy, nie przesyła sekretów do klienta i nie dodaje drugiego kanału alertów.

## Architektura

### Stan backupu

`deploy/scripts/backup-cron.sh` po każdym przebiegu zapisze atomowo plik `backup-health.state` w `${DATA_ROOT}/logs/`. Stan obejmie:

- czas ostatniego sukcesu lokalnego backupu,
- czas ostatniego sukcesu uploadu S3,
- identyfikator lub nazwę archiwum,
- etap, który zakończył się błędem,
- bezpieczny komunikat błędu bez haseł, tokenów i DSN.

Skrypt oznaczy sukces off-site tylko po poprawnym zakończeniu `s3-backup-sync.mjs`. Lokalny sukces pozostanie zapisany, gdy upload S3 zawiedzie, aby monitoring rozróżniał oba zdarzenia.

### Monitoring

`deploy/scripts/check-stack-health.sh` odczyta `backup-health.state` bez dostępu do kluczy S3. Sprawdzi:

- wiek ostatniego lokalnego backupu,
- wiek ostatniego uploadu off-site,
- ostatni błąd backupu lub uploadu,
- wiek ostatniego poprawnego restore drillu, gdy `RESTORE_DRILL_ENABLED=true`.

Domyślne progi wyniosą 30 godzin dla lokalnej i off-site kopii oraz 35 dni dla restore drillu. `deploy/.env.example` udokumentuje `RESTORE_DRILL_ENABLED` oraz nadpisania przez zmienne `BACKUP_MAX_AGE_SECONDS`, `BACKUP_OFFSITE_MAX_AGE_SECONDS` i `RESTORE_DRILL_MAX_AGE_SECONDS`.

Skrypt użyje obecnego throttlingu `STACK_HEALTH_REALERT_SECONDS` i `STACK_HEALTH_ALERT_URL`. Stan powrotu do normy wyczyści throttle dla danego alarmu.

### Restore drill

Nowa usługa Compose `restore-drill-monthly` uruchomi `deploy/scripts/restore-drill-cron.sh`. Kontener dostanie tylko dane wymagane do pobrania, weryfikacji i odtworzenia kopii: klucze S3, klucze backupu oraz połączenie do prywatnego Postgresa.

Usługa pozostanie wyłączona funkcjonalnie, dopóki operator nie ustawi `RESTORE_DRILL_ENABLED=true`. Domyślny harmonogram: pierwszy dzień miesiąca o 04:30 w `Europe/Warsaw`, po nocnym backupie. Zmienne `RESTORE_DRILL_DAY`, `RESTORE_DRILL_HOUR`, `RESTORE_DRILL_MINUTE` i `RESTORE_DRILL_CRON_TZ` pozwolą zmienić termin. `RESTORE_DRILL_ONCE=true` uruchomi jeden przebieg operatorski.

Przebieg:

1. Pobiera najnowszy zaszyfrowany obiekt z S3 do katalogu tymczasowego.
2. Odszyfrowuje archiwum zgodnie z `server/backups/service.ts`.
3. Weryfikuje `signature.json` i wszystkie wpisy z `checksums.json` przed użyciem dumpów.
4. Tworzy bazę `predikta_restore_drill`, odtwarza `schema.sql`, `roles.sql` i `data.sql`, a następnie sprawdza wymagane schematy i kluczowe liczniki tabel.
5. Zapisuje wynik do stanu operacyjnego i wysyła alert przy błędzie.
6. Usuwa scratch DB oraz wszystkie odszyfrowane artefakty przez `trap`, także po błędzie lub przerwaniu procesu.

Skrypt zaakceptuje wyłącznie literalną nazwę `predikta_restore_drill`. Odrzuci `postgres`, pustą nazwę i każdą wartość przekazaną przez środowisko. Nie wykona żadnego polecenia destrukcyjnego wobec produkcyjnej bazy.

### S3 i audit

`deploy/scripts/s3-backup-sync.mjs` otrzyma mechanizm wyboru najnowszego klucza backupu do drillu. Nie wypisze kluczy dostępowych ani nagłówków autoryzacji.

Po zakończeniu drillu skrypt wywoła nowy, backendowy endpoint backupów z raportem ograniczonym do statusu, czasu, identyfikatora archiwum i zredagowanego błędu. Backend wymusi kontekst administratora, rate limit i zapisze zdarzenie przez zaufany insert do `audit_logs`. UI nie dostanie możliwości uruchomienia ani fałszowania drillu.

## Obsługa błędów

- Brak konfiguracji S3: backup lokalny działa, stan oznacza brak off-site, monitoring alarmuje tylko gdy S3 zostało skonfigurowane.
- Nieudany backup lub upload: cron zapisuje błąd i zachowuje stan ostatniego sukcesu.
- Nieudany drill: skrypt nie próbuje restore produkcji, wykonuje cleanup i oznacza drill jako nieudany.
- Brak miejsca lub timeout: skrypt kończy działanie błędem, sprząta katalog tymczasowy i wysyła alert.
- Niezgodny podpis, checksumy lub liczniki: drill kończy się błędem przed uznaniem kopii za poprawną.

## Testy i weryfikacja

- Testy jednostkowe dla parsowania stanu, progów wieku, wyboru najnowszego obiektu i walidacji nazwy scratch DB.
- Testy backendowego endpointu: brak administratora, limit żądań, redakcja błędu i audit.
- `node --check` dla skryptu S3, `bash -n` dla skryptów shellowych i `docker compose ... config`.
- Ręczny przebieg `RESTORE_DRILL_ONCE=true` z kopią S3 poza produkcyjną bazą.
- Pełna weryfikacja repo: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`.

## Poza zakresem

- Automatyczny restore do produkcji.
- Zewnętrzny system observability i drugi webhook alertowy.
- Wysyłka backupów lub sekretów do klienta.
