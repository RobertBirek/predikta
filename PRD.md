# PRD.md

## Nazwa produktu
Core Admin Panel

## Cel produktu
Zbudować uniwersalny panel administracyjny jako wspólny rdzeń dla przyszłych aplikacji SaaS.

## Problem
Powtarzalna implementacja auth, onboarding, RBAC, settings i audit zwiększa koszt i czas uruchomienia nowych produktów.

## Zakres MVP
- Auth: email/password, Google OAuth, MFA/TOTP.
- User Area: dashboard, profile, settings, notifications, logs, about, onboarding.
- Admin Area: users, groups, roles, audit log, settings.
- System Settings: branding, SMTP, email templates, auth providers, registration, maintenance, webhooks.

## Reguły nadrzędne
- RLS domyślnie włączone.
- Operacje krytyczne tylko przez backend.
- Sekrety nie są odczytywalne po zapisie.
- Nie można utracić ostatniego super_admina.
