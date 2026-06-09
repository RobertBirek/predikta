-- Szablony e-mail helpdesku (edytowalne w /admin/settings/email-templates).
-- Powiadomienia SMTP helpdesku (edge function support-notify) renderują te szablony,
-- podstawiając zmienne {{...}}. ON CONFLICT DO NOTHING — nie nadpisuje edycji admina.
-- Dostępne zmienne:
--   support_new_ticket : {{subject}}, {{requester}}
--   support_reply      : {{subject}}
--   support_status     : {{subject}}, {{status}}

INSERT INTO public.email_templates (code, name, subject, html_body, plain_text_body, is_active)
VALUES
  (
    'support_new_ticket',
    'Helpdesk — nowe zgłoszenie (do obsługi)',
    '[Helpdesk] Nowe zgłoszenie: {{subject}}',
    '<p>Wpłynęło nowe zgłoszenie do obsługi.</p><p><strong>Temat:</strong> {{subject}}<br><strong>Zgłaszający:</strong> {{requester}}</p><p>Zaloguj się do panelu administracyjnego i otwórz Helpdesk, aby odpowiedzieć.</p>',
    E'Wpłynęło nowe zgłoszenie do obsługi.\n\nTemat: {{subject}}\nZgłaszający: {{requester}}\n\nZaloguj się do panelu administracyjnego i otwórz Helpdesk, aby odpowiedzieć.',
    true
  ),
  (
    'support_reply',
    'Helpdesk — odpowiedź na zgłoszenie (do użytkownika)',
    '[Helpdesk] Zgłoszenie: {{subject}}',
    '<p>Otrzymałeś nową odpowiedź obsługi w zgłoszeniu „{{subject}}”.</p><p>Zaloguj się do panelu i otwórz sekcję Pomoc, aby przeczytać i odpowiedzieć.</p>',
    E'Otrzymałeś nową odpowiedź obsługi w zgłoszeniu „{{subject}}”.\n\nZaloguj się do panelu i otwórz sekcję Pomoc, aby przeczytać i odpowiedzieć.',
    true
  ),
  (
    'support_status',
    'Helpdesk — zmiana statusu (do użytkownika)',
    '[Helpdesk] Zgłoszenie: {{subject}}',
    '<p>Status Twojego zgłoszenia „{{subject}}” został zmieniony na: <strong>{{status}}</strong>.</p><p>Zaloguj się do panelu i otwórz sekcję Pomoc, aby zobaczyć szczegóły.</p>',
    E'Status Twojego zgłoszenia „{{subject}}” został zmieniony na: {{status}}.\n\nZaloguj się do panelu i otwórz sekcję Pomoc, aby zobaczyć szczegóły.',
    true
  )
ON CONFLICT (code) DO NOTHING;
