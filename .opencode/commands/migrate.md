---
description: Sprawdza migracje i RLS w jednorazowym Supabase. Zapis trwały wymaga wskazania celu i zlecenia.
---

Użyj `predikta-migration`. Sprawdź kolejność, sumy kontrolne i uprawnienia. Domyślnie uruchom `PREDIKTA_TEST_REST=1 bash scripts/test-supabase-migrations.sh` na jednorazowej bazie. Podaj liczbę migracji i wyniki SQL oraz REST. Zgłoś brak lokalnych obrazów z nazwą i tagiem.

`deploy/scripts/apply-migrations.sh` zmienia trwałą bazę. Uruchamiaj go wyłącznie po wyraźnym zleceniu dla konkretnej instancji, sprawdzeniu celu, stanu kopii i zgodności wersji. Nie odczytuj sekretów do raportu. Przy braku zlecenia poprzestań na teście.
