export type SectionPage = "home" | "features" | "pricing" | "contact";

export type LandingSectionRow = {
  id: string;
  page: SectionPage;
  section_type: string;
  sort_order: number;
  is_published: boolean;
  content: Record<string, unknown>;
  component_code: string | null;
  component_fields: Record<string, FieldDef> | null;
  custom_css: string | null;
  auth_visibility: string;
  publish_at: string | null;
  translations: Record<string, Record<string, unknown>>;
  animation: string | null;
  animation_delay: number;
  password_hash: string;
  created_at: string;
  updated_at: string;
};

export type ReusableBlock = {
  id: string;
  name: string;
  section_type: string;
  content: Record<string, unknown>;
  created_at: string;
};

export type PageAnalytics = {
  id: string;
  page: string;
  event_type: string;
  session_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
};

export type LandingSectionTypeRow = {
  id: string;
  type_key: string;
  label: string;
  component_code: string;
  component_fields: Record<string, FieldDef>;
  created_at: string;
};

export type FieldType = "text" | "textarea" | "image" | "color" | "select" | "repeater" | "richtext";

export type FieldDef = {
  type: FieldType;
  label: string;
  required?: boolean;
  hint?: string;
  options?: { label: string; value: string }[];
  fields?: Record<string, FieldDef>;
};

export type SectionType = {
  type: string;
  label: string;
  component: React.ComponentType<{ content: Record<string, unknown>; className?: string }>;
  schema: Record<string, FieldDef>;
};

export type PromptGeneratorInput = {
  sectionLabel: string;
  description: string;
  fields: PromptField[];
};

export type PromptField = {
  name: string;
  type: FieldType;
  required: boolean;
  description: string;
};

export type BlogCategoryRow = {
  id: string;
  name: string;
  slug: string;
};

export type BlogPostRow = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  featured_image: string;
  author: string;
  category_id: string | null;
  is_published: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};
