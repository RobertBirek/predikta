export type SeoSettings = {
  page: string;
  meta_title: string;
  meta_description: string;
  og_image: string;
};

export type SeoPage = 'home' | 'features' | 'pricing' | 'contact' | 'blog';

export const SEO_PAGES: { key: SeoPage; label: string }[] = [
  { key: 'home', label: 'Strona główna' },
  { key: 'features', label: 'Funkcje' },
  { key: 'pricing', label: 'Cennik' },
  { key: 'contact', label: 'Kontakt' },
  { key: 'blog', label: 'Blog' },
];
