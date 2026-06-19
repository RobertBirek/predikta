-- Seed login page template
insert into landing_page_templates (name, slug, description, sections, metadata)
values (
  'Strona logowania',
  'login',
  'Pełna strona logowania z formularzem, logowaniem przez OAuth i linkami do rejestracji',
  '[{"section_type": "login_form", "content": {}}]'::jsonb,
  '{"template_name": "Strona logowania", "slug": "login"}'::jsonb
)
on conflict (slug) do nothing;
