-- Szablony e-mail dla powiadomień modułów (edge function module-notify).
-- Edytowalne w /admin/settings/email-templates. ON CONFLICT DO NOTHING — nie nadpisuje edycji.
-- Szablony account_activated / account_deactivated istnieją już z seeda bazowego i są reużyte.
-- Dostępne zmienne:
--   subscription_granted / subscription_revoked : {{plan}}
--   data_request_status                         : {{type}}, {{status}}
--   announcement_published                      : {{title}}, {{body}}

INSERT INTO public.email_templates (code, name, subject, html_body, plain_text_body, is_active)
VALUES
  (
    'subscription_granted',
    'Subskrypcje — plan przyznany (do użytkownika)',
    'Plan został przyznany: {{plan}}',
    '<p>Przyznano Ci plan: <strong>{{plan}}</strong>.</p><p>Zaloguj się do panelu, aby zobaczyć szczegóły swojej subskrypcji.</p>',
    E'Przyznano Ci plan: {{plan}}.\n\nZaloguj się do panelu, aby zobaczyć szczegóły swojej subskrypcji.',
    true
  ),
  (
    'subscription_revoked',
    'Subskrypcje — plan odebrany (do użytkownika)',
    'Plan został odebrany: {{plan}}',
    '<p>Twój plan <strong>{{plan}}</strong> został odebrany.</p><p>W razie pytań skontaktuj się z obsługą.</p>',
    E'Twój plan {{plan}} został odebrany.\n\nW razie pytań skontaktuj się z obsługą.',
    true
  ),
  (
    'data_request_status',
    'RODO — zmiana statusu wniosku (do użytkownika)',
    'Aktualizacja wniosku RODO: {{type}}',
    '<p>Status Twojego wniosku (<strong>{{type}}</strong>) został zmieniony na: <strong>{{status}}</strong>.</p><p>Zaloguj się do panelu, aby zobaczyć szczegóły.</p>',
    E'Status Twojego wniosku ({{type}}) został zmieniony na: {{status}}.\n\nZaloguj się do panelu, aby zobaczyć szczegóły.',
    true
  ),
  (
    'announcement_published',
    'Ogłoszenia — publikacja (do odbiorców)',
    '[Ogłoszenie] {{title}}',
    '<h2>{{title}}</h2><p>{{body}}</p><p>Zaloguj się do panelu, aby zobaczyć szczegóły.</p>',
    E'{{title}}\n\n{{body}}\n\nZaloguj się do panelu, aby zobaczyć szczegóły.',
    true
  )
ON CONFLICT (code) DO NOTHING;
