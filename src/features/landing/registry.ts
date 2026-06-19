import type { SectionType } from './types';
import HeroSection from './sections/HeroSection';
import FeaturesSection from './sections/FeaturesSection';
import PricingSection from './sections/PricingSection';
import CTASection from './sections/CTASection';
import TestimonialsSection from './sections/TestimonialsSection';
import FAQSection from './sections/FAQSection';
import ContactSection from './sections/ContactSection';
import ContactFormSection from './sections/ContactFormSection';
import NewsletterSection from './sections/NewsletterSection';
import CountdownSection from './sections/CountdownSection';
import ReviewsSection from './sections/ReviewsSection';
import AdSection from './sections/AdSection';
import SocialLinksSection from './sections/SocialLinksSection';
import LoginFormSection from './sections/LoginFormSection';

export const sectionRegistry: SectionType[] = [
  {
    type: 'hero',
    label: 'Hero (Nagłówek)',
    component: HeroSection,
    schema: {
      headline: { type: 'text', label: 'Nagłówek', required: true },
      subheadline: { type: 'textarea', label: 'Podnagłówek' },
      ctaText: { type: 'text', label: 'Tekst przycisku' },
      ctaLink: { type: 'text', label: 'Link przycisku' },
      secondaryCtaText: { type: 'text', label: 'Tekst drugiego przycisku' },
      secondaryCtaLink: { type: 'text', label: 'Link drugiego przycisku' },
      backgroundImage: { type: 'image', label: 'Obraz tła' },
      overlayColor: { type: 'color', label: 'Kolor nakładki' },
    },
  },
  {
    type: 'features',
    label: 'Funkcje (Siatka)',
    component: FeaturesSection,
    schema: {
      headline: { type: 'text', label: 'Nagłówek' },
      description: { type: 'textarea', label: 'Opis' },
      columns: {
        type: 'select',
        label: 'Kolumny',
        options: [
          { label: '2', value: '2' },
          { label: '3', value: '3' },
          { label: '4', value: '4' },
        ],
      },
      items: {
        type: 'repeater',
        label: 'Funkcje',
        fields: {
          icon: { type: 'text', label: 'Ikona (znak)', hint: 'Pojedynczy emoji lub znak' },
          title: { type: 'text', label: 'Tytuł', required: true },
          description: { type: 'textarea', label: 'Opis' },
        },
      },
    },
  },
  {
    type: 'pricing',
    label: 'Cennik',
    component: PricingSection,
    schema: {
      headline: { type: 'text', label: 'Nagłówek' },
      description: { type: 'textarea', label: 'Opis' },
      highlightPlan: { type: 'text', label: 'Wyróżniony plan', hint: 'ID planu z subskrypcji' },
    },
  },
  {
    type: 'cta',
    label: 'Wezwanie do działania (CTA)',
    component: CTASection,
    schema: {
      headline: { type: 'text', label: 'Nagłówek', required: true },
      description: { type: 'textarea', label: 'Opis' },
      buttonText: { type: 'text', label: 'Tekst przycisku' },
      buttonLink: { type: 'text', label: 'Link przycisku' },
      backgroundImage: { type: 'image', label: 'Obraz tła' },
    },
  },
  {
    type: 'testimonials',
    label: 'Opinie',
    component: TestimonialsSection,
    schema: {
      headline: { type: 'text', label: 'Nagłówek' },
      items: {
        type: 'repeater',
        label: 'Opinie',
        fields: {
          author: { type: 'text', label: 'Autor', required: true },
          role: { type: 'text', label: 'Stanowisko' },
          text: { type: 'textarea', label: 'Treść opinii', required: true },
          avatar: { type: 'image', label: 'Awatar' },
        },
      },
    },
  },
  {
    type: 'faq',
    label: 'FAQ',
    component: FAQSection,
    schema: {
      headline: { type: 'text', label: 'Nagłówek' },
      items: {
        type: 'repeater',
        label: 'Pytania',
        fields: {
          question: { type: 'text', label: 'Pytanie', required: true },
          answer: { type: 'textarea', label: 'Odpowiedź', required: true },
        },
      },
    },
  },
  {
    type: 'contact_form',
    label: 'Formularz kontaktowy',
    component: ContactFormSection,
    schema: {
      headline: { type: 'text', label: 'Nagłówek' },
      description: { type: 'textarea', label: 'Opis' },
    },
  },
  {
    type: 'newsletter',
    label: 'Newsletter (zapis)',
    component: NewsletterSection,
    schema: {
      headline: { type: 'text', label: 'Nagłówek' },
      description: { type: 'textarea', label: 'Opis' },
      buttonText: { type: 'text', label: 'Tekst przycisku' },
      placeholder: { type: 'text', label: 'Placeholder email' },
    },
  },
  {
    type: 'countdown',
    label: 'Countdown (odliczanie)',
    component: CountdownSection,
    schema: {
      headline: { type: 'text', label: 'Nagłówek' },
      description: { type: 'textarea', label: 'Opis' },
      targetDate: { type: 'text', label: 'Data docelowa', hint: 'ISO 8601, np. 2027-01-01T00:00:00Z', required: true },
      backgroundImage: { type: 'image', label: 'Obraz tła' },
      overlayColor: { type: 'color', label: 'Kolor nakładki' },
      endText: { type: 'text', label: 'Tekst po zakończeniu', hint: 'Gdy licznik dojdzie do zera' },
    },
  },
  {
    type: 'reviews',
    label: 'Opinie użytkowników',
    component: ReviewsSection,
    schema: {
      headline: { type: 'text', label: 'Nagłówek' },
      description: { type: 'textarea', label: 'Opis' },
      items: {
        type: 'repeater',
        label: 'Opinie',
        fields: {
          author: { type: 'text', label: 'Autor', required: true },
          rating: { type: 'text', label: 'Ocena (1-5)' },
          title: { type: 'text', label: 'Tytuł' },
          content: { type: 'textarea', label: 'Treść', required: true },
        },
      },
    },
  },
  {
    type: 'ad',
    label: 'Reklama (AdSense)',
    component: AdSection,
    schema: {
      placementCode: { type: 'text', label: 'Kod placementu', hint: 'Domyślnie: landing_section_ad' },
    },
  },
  {
    type: 'contact',
    label: 'Kontakt (dane)',
    component: ContactSection,
    schema: {
      headline: { type: 'text', label: 'Nagłówek' },
      description: { type: 'textarea', label: 'Opis' },
      email: { type: 'text', label: 'Email' },
      phone: { type: 'text', label: 'Telefon' },
      address: { type: 'textarea', label: 'Adres' },
    },
  },
  {
    type: 'social_links',
    label: 'Media społecznościowe',
    component: SocialLinksSection,
    schema: {
      headline: { type: 'text', label: 'Nagłówek' },
      description: { type: 'textarea', label: 'Opis' },
    },
  },
  {
    type: 'login_form',
    label: 'Formularz logowania',
    component: LoginFormSection,
    schema: {
      headline: { type: 'text', label: 'Nagłówek' },
      description: { type: 'textarea', label: 'Opis' },
      buttonText: { type: 'text', label: 'Tekst przycisku' },
      redirectPath: { type: 'text', label: 'Ścieżka po zalogowaniu' },
    },
  },
];

export function getSectionType(type: string): SectionType | undefined {
  return sectionRegistry.find((s) => s.type === type);
}

export function getSectionLabel(type: string): string {
  return getSectionType(type)?.label ?? type;
}
