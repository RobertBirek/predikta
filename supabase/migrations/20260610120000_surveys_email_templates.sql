-- Szablony e-mail ankiet (edytowalne w /admin/settings/email-templates).
-- Powiadomienia SMTP (edge function survey-notify) renderują te szablony,
-- podstawiając zmienne {{...}}. ON CONFLICT DO NOTHING — nie nadpisuje edycji admina.
-- Dostępne zmienne:
--   survey_new : {{title}}, {{description}}

INSERT INTO public.email_templates (code, name, subject, html_body, plain_text_body, is_active)
VALUES
  (
    'survey_new',
    'Ankiety — nowa ankieta (do użytkowników)',
    '[Ankiety] Nowa ankieta: {{title}}',
    '<p>Pojawiła się nowa ankieta do wypełnienia.</p><p><strong>{{title}}</strong></p><p>{{description}}</p><p>Zaloguj się do panelu i otwórz sekcję Ankiety, aby wypełnić.</p>',
    E'Pojawiła się nowa ankieta do wypełnienia.\n\n{{title}}\n\n{{description}}\n\nZaloguj się do panelu i otwórz sekcję Ankiety, aby wypełnić.',
    true
  )
ON CONFLICT (code) DO NOTHING;
