ALTER TABLE ui_component_assets
  DROP CONSTRAINT IF EXISTS ui_component_assets_source_type_check,
  ADD CONSTRAINT ui_component_assets_source_type_check
    CHECK (source_type IN ('widget', 'theme', 'font', 'icon', 'section', 'page'));
