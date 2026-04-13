

# Plan: Dopracowanie UX krytycznych flow — Restore, Migration, Setup Wizard

## Zakres

Ulepszenie czytelności i bezpieczeństwa UX w trzech plikach, bez zmian w backendzie, layoutach ani routingu. Dodanie: compatibility badges, destructive warnings, preflight summaries, job status timeline, sekcje informacyjne o skutkach operacji.

---

## 1. `DatabaseRestoreTab.tsx` — rozbudowa

### Nowe elementy:
- **Sekcja „Co obejmuje restore"**: lista (ikony check): konfiguracja, uprawnienia, ustawienia, profile użytkowników, grupy, role
- **Sekcja „Czego restore nie obejmuje"**: lista (ikony X): pliki w storage, hasła użytkowników, tokeny sesji, konfiguracja SMTP
- **Ostrzeżenie auth**: karta z ikoną AlertTriangle — „Po przywróceniu danych użytkownicy mogą wymagać ponownego logowania. Sesje aktywne mogą zostać unieważnione."
- **Compatibility badge** na wybranym backupie: Zgodny / Zgodny po migracji / Niezgodny (placeholder logic na podstawie `_meta` w nazwie)
- **Preflight result summary** po wybraniu backupu/pliku: karta z podsumowaniem — nazwa, rozmiar, data, liczba tabel, status zgodności
- **Job status timeline** podczas restore: zamiast prostego progress bar, dodać etapy z ikonami (Walidacja → Import danych → Weryfikacja → Zakończenie) z aktualnym statusem każdego

### Rozbudowa ConfirmDialog:
- Opis w dialogu bardziej szczegółowy: wymienione skutki (nadpisanie danych, unieważnienie sesji)

---

## 2. `DatabaseMigrationTab.tsx` — rozbudowa

### Krok 3 (Preview) — dodać:
- **Sekcja „Co zostanie przeniesione"**: lista zaznaczonych tabel z ikonami check
- **Sekcja „Czego migracja nie obejmuje"**: storage, konfiguracja auth providers, sekrety, tokeny
- **Ostrzeżenie auth**: „Po migracji użytkownicy będą musieli zalogować się ponownie w nowej instancji"

### Krok 4 (Potwierdzenie) — rozbudować:
- **Preflight checklist**: lista z badge (OK/Uwaga): połączenie docelowe, schemat zgodny, wybrano tabele, backup źródłowy wykonany
- Rozbudowa destructive warning o konkretne skutki

### Krok 5 (Status) — dodać:
- **Job status timeline**: etapy z ikonami i statusami (Eksport źródła → Transfer → Import do docelowej → Weryfikacja → Cutover)
- Każdy etap: ikona (pending/running/done/error) + nazwa + czas
- Badge ogólny statusu: W kolejce / W toku / Zakończona / Błąd / Wycofana

---

## 3. `SetupWizardPage.tsx` — rozbudowa kroku 4 (Źródło danych)

### Dodać rozróżnienie wizualne:
- **Dane domyślne (seed)**: badge „Minimalny zestaw" + opis: „Podstawowe uprawnienia i konfiguracja. Brak danych użytkowników."
- **Backup z listy**: dodać compatibility badge przy każdym backupie (Zgodny / Niezgodny — placeholder)
- **Upload pliku**: po wgraniu pliku — preflight summary (nazwa, rozmiar, czy zawiera `_meta`)

### Dodać sekcję informacyjną pod wyborem:
- Karta z tabelą porównawczą: co zawiera seed vs. backup vs. pełny restore (3 kolumny, checkmarks)

### Krok 5 (Podsumowanie) — rozbudować:
- Dodać ostrzeżenie auth: „Po instalacji z backupu konta użytkowników nie będą automatycznie aktywne — wymagane ponowne logowanie"
- Wyraźne rozróżnienie wizualne seed vs restore (badge + kolor karty)

---

## 4. `BackupDetailsSheet.tsx` — rozbudowa

- Dodać pola: Wersja aplikacji, Wersja schematu, Liczba tabel, Liczba rekordów (placeholdery)
- Compatibility badge z kolorami: zielony (Zgodny), żółty (Wymaga migracji), czerwony (Niezgodny)
- Sekcja ostrzeżeń jeśli niezgodny

---

## Pliki do zmodyfikowania

| Plik | Zmiana |
|------|--------|
| `src/pages/admin/settings/database/DatabaseRestoreTab.tsx` | Sekcje informacyjne, preflight, timeline, ostrzeżenia auth |
| `src/pages/admin/settings/database/DatabaseMigrationTab.tsx` | Preview rozbudowany, preflight checklist, job timeline |
| `src/pages/SetupWizardPage.tsx` | Rozróżnienie seed/backup/restore, compatibility badges, ostrzeżenia |
| `src/pages/admin/settings/database/BackupDetailsSheet.tsx` | Metadane, compatibility badge |

Bez zmian: backend, layouty, sidebar, routing, inne ekrany.

