# Hardening granic zaufania restore drillu

**Data:** 2026-08-31
**Status:** zatwierdzony projekt

## Cel

Restore drill uruchamia scratch wyłącznie po utrwaleniu audytu `started` i po fail-closed walidacji kodu, topologii Compose oraz kontraktu ACL. Żaden zasób zawierający sekrety nie powstaje przed markerem lifecycle.

## Pakiet 1: lifecycle audytu

Wrapper rozdziela preflight na część bezsekretową i start zasobów. Przed pierwszym utworzeniem kontenera, wolumenu lub sieci zapisuje atomowy prywatny marker i potwierdza audit `backup.restore_drill_started`. Dopiero wtedy tworzy scratch DB, runner i fetchera.

Recovery obsługuje każdy marker `started`, także gdy host padnie przed uruchomieniem pierwszego kontenera. Niepowodzenie zapisu albo potwierdzenia audytu kończy run przed użyciem sekretów S3, backupu lub scratch credentials. Testy sprawdzą tę kolejność i brak secret-bearing kontenerów przed audytem.

## Pakiet 2: zaufany bundle i Compose

Wrapper przed renderowaniem Compose waliduje statyczną allowlistę plików wykonywanych lub montowanych przez scratch. Każdy plik i katalog nadrzędny musi mieć zaufanego właściciela, brak symlinków i hardlinków, brak zapisu dla grupy i innych oraz limit rozmiaru. Manifest oczekiwanych SHA-256 wiąże bundle z wersją wrappera.

Compose montuje pojedyncze, zweryfikowane pliki tylko do odczytu. Guard waliduje dokładny model usług, sieci, mountów i uprawnień. Odrzuca dodatkowe bind-mounty, porty, `privileged`, `cap_add`, urządzenia, Docker socket, hostowe namespace’y i pola poza allowlistą.

Harness testowy korzysta tylko z lokalnie obecnego immutable image ID, uruchamia Docker z `--pull=never`, bez egressu, ze zredukowanymi capabilities, `no-new-privileges`, limitem CPU/pamięci/PID, prywatnym tmpfs, etykietami runu i obowiązkowym potwierdzeniem cleanupu. Brak obrazu kończy wymagany job testowy błędem, a nie pominięciem.

## Pakiet 3: pełny kontrakt ACL

Normalizacja dotyczy wyłącznie `auth.users`, `storage.buckets` i `storage.objects`. Dopuszcza tylko bezpośredni, niegrantowalny `USAGE` i DML dwóch ról technicznych. Ownership pozostaje przy `supabase_admin`.

Bootstrap i verifier rekurencyjnie analizują membership w obu kierunkach. Każde połączenie między rolą techniczną a `anon`, `authenticated` lub `service_role` jest naruszeniem polityki niezależnie od kierunku dziedziczenia. Osobno verifier ocenia rzeczywiste prawa w kierunku dziedziczenia: `has_*_privilege` obejmuje bezpośrednie ACL, `PUBLIC`, role pośrednie oraz predefiniowane `pg_read_all_data` i `pg_write_all_data`. Dla chronionych schematów, tabel i kolumn odrzuca też `rolsuper` oraz ownership. `rolbypassrls` sam nie jest ACL i pozostaje dozwolony, ale nie omija kontroli efektywnego dostępu. Odrzucane są grant option, `PUBLIC`, `CREATE`, `TRUNCATE`, `REFERENCES`, `TRIGGER` i każdy nieallowlistowany privilege techniczny.

Testy obejmują oba kierunki wielopoziomowego membershipu, prawa tabel i kolumn ról aplikacyjnych oraz dokładne tokeny błędów. Przypadki access testują kierunek dziedziczenia, a nie samą łączność grafu. Dokumentacja opisuje rozdział między ACL zachowanym w dumpie i ograniczoną normalizacją ownership-derived ACL po restore.

## Granice

Projekt nadal testuje tylko kontrakt PostgreSQL scratch. Nie uruchamia usług Auth, Storage ani Realtime, nie odtwarza plików Storage i nie odszyfrowuje Vault.
