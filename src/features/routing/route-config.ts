import type { LucideIcon } from 'lucide-react';
import {
  Bell,
  Boxes,
  Building2,
  ClipboardCheck,
  ClipboardList,
  Construction,
  Database,
  CreditCard,
  FileText,
  FolderOpen,
  Info,
  LayoutDashboard,
  KeyRound,
  Lock,
  Mail,
  Palette,
  Settings,
  Shield,
  User,
  UserPlus,
  Users,
  Webhook,
  Bot,
  FileCheck2,
  BarChart3,
  ToggleLeft,
  Megaphone,
  HardDrive,
  Clock,
  ShieldCheck,
  BadgeCheck,
  LifeBuoy,
  Inbox,
  BadgeDollarSign,
  Globe,
  WandSparkles,
  Navigation,
  MessageSquare,
  Search,
  AlertTriangle,
  Calendar,
} from 'lucide-react';

export type AppPermission =
  | 'users.read'
  | 'users.manage'
  | 'groups.read'
  | 'roles.read'
  | 'audit.read'
  | 'settings.read'
  | 'modules.read'
  | 'payments.read'
  | 'payments.manage'
  | 'payments.events.read'
  | 'api.keys.read'
  | 'api.keys.manage'
  | 'ai.providers.read'
  | 'ai.providers.manage'
  | 'ai.providers.test'
  | 'ai.providers.sync'
  | 'ai.providers.delete'
  | 'ai.pricing.read'
  | 'ai.pricing.manage'
  | 'ai.budget.manage'
  | 'ai.models.manage'
  | 'ai.usage.read'
  | 'ai.usage.write'
  | 'ai.runtime.invoke'
  | 'feature_flags.read'
  | 'feature_flags.manage'
  | 'announcements.read'
  | 'announcements.manage'
  | 'storage.read'
  | 'storage.manage'
  | 'jobs.read'
  | 'jobs.manage'
  | 'compliance.read'
  | 'compliance.manage'
  | 'subscriptions.read'
  | 'subscriptions.manage'
  | 'support.read'
  | 'support.manage'
  | 'ads.read'
  | 'ads.manage'
  | 'surveys.read'
  | 'surveys.manage';

export type AppSection = 'user' | 'business' | 'admin';

export type AppSectionDefinition = {
  key: AppSection;
  label: string;
  searchHeading: string;
  rootPath: string;
};

export const APP_SECTIONS: AppSectionDefinition[] = [
  { key: 'user', label: 'Strefa użytkownika', searchHeading: 'Strefa użytkownika', rootPath: '/dashboard' },
  { key: 'business', label: 'Strefa biznesowa', searchHeading: 'Biznes', rootPath: '/business' },
  { key: 'admin', label: 'Administracja', searchHeading: 'Administracja', rootPath: '/admin' },
];

export function getAppSectionDefinition(section: AppSection) {
  return APP_SECTIONS.find((entry) => entry.key === section)!;
}

export type AdminNavArea = 'overview' | 'operations' | 'configuration' | 'content' | 'tools';

export type UserNavArea = 'overview' | 'account' | 'settings';

export type UserNavAreaDefinition = {
  key: UserNavArea;
  label: string;
  shortLabel: string;
};

export const USER_NAV_AREAS: UserNavAreaDefinition[] = [
  { key: 'overview', label: 'Przegląd', shortLabel: 'Start' },
  { key: 'account', label: 'Konto użytkownika', shortLabel: 'Konto' },
  { key: 'settings', label: 'Ustawienia użytkownika', shortLabel: 'Ustawienia' },
];

export const ADMIN_NAV_AREAS: { key: AdminNavArea; label: string }[] = [
  { key: 'overview', label: 'Przegląd' },
  { key: 'operations', label: 'Operacje' },
  { key: 'configuration', label: 'Konfiguracja' },
  { key: 'content', label: 'Treści i WWW' },
  { key: 'tools', label: 'Narzędzia' },
];

export type AppRouteMeta = {
  path: string;
  label: string;
  icon?: LucideIcon;
  section: AppSection;
  moduleKey?: string;
  navGroup?: string;
  userNavArea?: UserNavArea;
  userNavOrder?: number;
  navArea?: AdminNavArea;
  navOrder?: number;
  sidebarVisible?: boolean;
  searchable?: boolean;
  breadcrumbs?: string[];
  requiresAdmin?: boolean;
  requiredPermissions?: AppPermission[];
};

export const APP_ROUTES: AppRouteMeta[] = [

  { path: '/dashboard', label: 'Panel', icon: LayoutDashboard, section: 'user', moduleKey: 'dashboard', navGroup: 'Start', userNavArea: 'overview', userNavOrder: 10, searchable: true },
  { path: '/notifications', label: 'Powiadomienia', icon: Bell, section: 'user', navGroup: 'Na bieżąco', userNavArea: 'overview', userNavOrder: 20, searchable: true },
  { path: '/logs', label: 'Logi aktywności', icon: ClipboardList, section: 'user', navGroup: 'Na bieżąco', userNavArea: 'overview', userNavOrder: 30, searchable: true },
  { path: '/profile', label: 'Profil', icon: User, section: 'user', navGroup: 'Profil i dane', userNavArea: 'account', userNavOrder: 10, searchable: true },
  { path: '/settings', label: 'Ustawienia', icon: Settings, section: 'user', navGroup: 'Personalizacja', userNavArea: 'settings', userNavOrder: 10, searchable: true },
  { path: '/payments', label: 'Płatności', icon: CreditCard, section: 'user', moduleKey: 'payments', navGroup: 'Plan i rozliczenia', userNavArea: 'account', userNavOrder: 20, searchable: true },
  { path: '/support', label: 'Pomoc', icon: LifeBuoy, section: 'user', moduleKey: 'support', navGroup: 'Kontakt i opinie', userNavArea: 'account', userNavOrder: 30, searchable: true },
  { path: '/surveys', label: 'Ankiety', icon: ClipboardCheck, section: 'user', moduleKey: 'surveys', navGroup: 'Kontakt i opinie', userNavArea: 'account', userNavOrder: 40, searchable: true },
  { path: '/opinie', label: 'Moja opinia', icon: MessageSquare, section: 'user', navGroup: 'Kontakt i opinie', userNavArea: 'account', userNavOrder: 50, searchable: true },
  { path: '/about', label: 'O aplikacji', icon: Info, section: 'user', navGroup: 'O systemie', userNavArea: 'settings', userNavOrder: 20, searchable: true },

  { path: '/admin', label: 'Panel', icon: LayoutDashboard, section: 'admin', moduleKey: 'admin_dashboard', navArea: 'overview', navGroup: 'Menu główne', navOrder: 10, searchable: true, requiresAdmin: true, breadcrumbs: ['Admin'] },
  { path: '/admin/modules', label: 'Moduły systemowe', icon: Settings, section: 'admin', moduleKey: 'modules_admin', navArea: 'overview', navGroup: 'Menu główne', navOrder: 20, searchable: true, requiresAdmin: true, requiredPermissions: ['modules.read'], breadcrumbs: ['Admin', 'Moduły systemowe'] },
  { path: '/admin/profile', label: 'Profil admina', icon: User, section: 'admin', navArea: 'overview', navGroup: 'Konto', navOrder: 30, searchable: true, requiresAdmin: true, breadcrumbs: ['Admin', 'Profil admina'] },

  { path: '/admin/users', label: 'Użytkownicy', icon: Users, section: 'admin', navArea: 'operations', navGroup: 'Użytkownicy', navOrder: 10, searchable: true, requiresAdmin: true, requiredPermissions: ['users.read'], breadcrumbs: ['Admin', 'Użytkownicy'] },
  { path: '/admin/users/:userId', label: 'Szczegóły użytkownika', section: 'admin', navArea: 'operations', sidebarVisible: false, searchable: false, requiresAdmin: true, requiredPermissions: ['users.read'], breadcrumbs: ['Admin', 'Użytkownicy', 'Szczegóły'] },
  { path: '/admin/groups', label: 'Grupy', icon: FolderOpen, section: 'admin', navArea: 'operations', navGroup: 'Użytkownicy', navOrder: 20, searchable: true, requiresAdmin: true, requiredPermissions: ['groups.read'], breadcrumbs: ['Admin', 'Grupy'] },
  { path: '/admin/roles', label: 'Role', icon: Shield, section: 'admin', navArea: 'operations', navGroup: 'Użytkownicy', navOrder: 30, searchable: true, requiresAdmin: true, requiredPermissions: ['roles.read'], breadcrumbs: ['Admin', 'Role'] },
  { path: '/admin/audit-log', label: 'Logi aktywności', icon: FileText, section: 'admin', navArea: 'operations', navGroup: 'Monitoring', navOrder: 40, searchable: true, requiresAdmin: true, requiredPermissions: ['audit.read'], breadcrumbs: ['Admin', 'Logi aktywności'] },

  { path: '/admin/settings/company', label: 'Firma', icon: Building2, section: 'admin', navArea: 'configuration', navGroup: 'Ogólne', navOrder: 10, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Firma'] },
  { path: '/admin/settings/branding', label: 'Branding', icon: Palette, section: 'admin', navArea: 'configuration', navGroup: 'Ogólne', navOrder: 20, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Branding'] },
  { path: '/admin/settings/seo', label: 'SEO', icon: Search, section: 'admin', navArea: 'configuration', navGroup: 'Ogólne', navOrder: 30, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'SEO'] },
  { path: '/admin/settings/social-media', label: 'Media społecznościowe', icon: Globe, section: 'admin', navArea: 'configuration', navGroup: 'Ogólne', navOrder: 25, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Media społecznościowe'] },
  { path: '/admin/settings/auth', label: 'Autoryzacja', icon: Lock, section: 'admin', navArea: 'configuration', navGroup: 'Bezpieczeństwo', navOrder: 10, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Autoryzacja'] },
  { path: '/admin/settings/registration', label: 'Rejestracja', icon: UserPlus, section: 'admin', navArea: 'configuration', navGroup: 'Bezpieczeństwo', navOrder: 20, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Rejestracja'] },
  { path: '/admin/settings/compliance', label: 'Zgody / RODO', icon: ShieldCheck, section: 'admin', moduleKey: 'compliance_admin', navArea: 'configuration', navGroup: 'Bezpieczeństwo', navOrder: 30, searchable: true, requiresAdmin: true, requiredPermissions: ['compliance.read'], breadcrumbs: ['Admin', 'Ustawienia', 'RODO'] },
  { path: '/admin/settings/cookies', label: 'Cookies / RODO', icon: ShieldCheck, section: 'admin', navArea: 'configuration', navGroup: 'Bezpieczeństwo', navOrder: 40, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Cookies'] },
  { path: '/admin/settings/smtp', label: 'SMTP', icon: Mail, section: 'admin', navArea: 'configuration', navGroup: 'Komunikacja', navOrder: 10, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'SMTP'] },
  { path: '/admin/settings/email-outbox', label: 'Kolejka e-mail', icon: Inbox, section: 'admin', navArea: 'configuration', navGroup: 'Komunikacja', navOrder: 20, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Kolejka e-mail'] },
  { path: '/admin/settings/email-templates', label: 'Szablony email', icon: FileText, section: 'admin', navArea: 'configuration', navGroup: 'Komunikacja', navOrder: 30, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Szablony email'] },
  { path: '/admin/settings/legal', label: 'Dokumenty prawne', icon: FileCheck2, section: 'admin', navArea: 'configuration', navGroup: 'Komunikacja', navOrder: 40, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Dokumenty prawne'] },
  { path: '/admin/settings/auto-reply', label: 'Auto-reply', icon: Mail, section: 'admin', navArea: 'configuration', navGroup: 'Komunikacja', navOrder: 50, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Auto-reply'] },
  { path: '/admin/settings/maintenance', label: 'Konserwacja', icon: Construction, section: 'admin', navArea: 'configuration', navGroup: 'System', navOrder: 10, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Konserwacja'] },
  { path: '/admin/settings/webhooks', label: 'Webhooks', icon: Webhook, section: 'admin', moduleKey: 'webhooks_admin', navArea: 'configuration', navGroup: 'System', navOrder: 20, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Webhooks'] },
  { path: '/admin/settings/database', label: 'Baza danych', icon: Database, section: 'admin', navArea: 'configuration', navGroup: 'System', navOrder: 30, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Baza danych'] },
  { path: '/admin/settings/api', label: 'API', icon: KeyRound, section: 'admin', moduleKey: 'api_admin', navArea: 'configuration', navGroup: 'System', navOrder: 40, searchable: true, requiresAdmin: true, requiredPermissions: ['api.keys.manage'], breadcrumbs: ['Admin', 'Ustawienia', 'API'] },
  { path: '/admin/settings/jobs', label: 'Cron / Zadania', icon: Clock, section: 'admin', moduleKey: 'jobs_admin', navArea: 'configuration', navGroup: 'System', navOrder: 50, searchable: true, requiresAdmin: true, requiredPermissions: ['jobs.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Zadania'] },
  { path: '/admin/settings/ai', label: 'AI', icon: Bot, section: 'admin', moduleKey: 'ai_admin', navArea: 'configuration', navGroup: 'Usługi', navOrder: 10, searchable: true, requiresAdmin: true, requiredPermissions: ['ai.providers.read'], breadcrumbs: ['Admin', 'Ustawienia', 'AI'] },
  { path: '/admin/settings/ai/providers', label: 'AI — providerzy', section: 'admin', moduleKey: 'ai_admin', navArea: 'configuration', sidebarVisible: false, searchable: false, requiresAdmin: true, requiredPermissions: ['ai.providers.read'], breadcrumbs: ['Admin', 'Ustawienia', 'AI', 'Providerzy'] },
  { path: '/admin/settings/ai/providers/new', label: 'Nowy provider AI', section: 'admin', moduleKey: 'ai_admin', navArea: 'configuration', sidebarVisible: false, searchable: false, requiresAdmin: true, requiredPermissions: ['ai.providers.manage'], breadcrumbs: ['Admin', 'Ustawienia', 'AI', 'Nowy provider'] },
  { path: '/admin/settings/ai/providers/:providerId', label: 'Szczegóły providera', section: 'admin', moduleKey: 'ai_admin', navArea: 'configuration', sidebarVisible: false, searchable: false, requiresAdmin: true, requiredPermissions: ['ai.providers.read'], breadcrumbs: ['Admin', 'Ustawienia', 'AI', 'Provider'] },
  { path: '/admin/settings/ai/providers/:providerId/edit', label: 'Edycja providera', section: 'admin', moduleKey: 'ai_admin', navArea: 'configuration', sidebarVisible: false, searchable: false, requiresAdmin: true, requiredPermissions: ['ai.providers.manage'], breadcrumbs: ['Admin', 'Ustawienia', 'AI', 'Edycja providera'] },
  { path: '/admin/settings/feature-flags', label: 'Flagi funkcji', icon: ToggleLeft, section: 'admin', moduleKey: 'feature_flags_admin', navArea: 'configuration', navGroup: 'Usługi', navOrder: 20, searchable: true, requiresAdmin: true, requiredPermissions: ['feature_flags.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Flagi funkcji'] },
  { path: '/admin/settings/announcements', label: 'Ogłoszenia', icon: Megaphone, section: 'admin', moduleKey: 'announcements_admin', navArea: 'configuration', navGroup: 'Usługi', navOrder: 30, searchable: true, requiresAdmin: true, requiredPermissions: ['announcements.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Ogłoszenia'] },
  { path: '/admin/settings/storage', label: 'Storage / Pliki', icon: HardDrive, section: 'admin', moduleKey: 'storage_admin', navArea: 'configuration', navGroup: 'Usługi', navOrder: 40, searchable: true, requiresAdmin: true, requiredPermissions: ['storage.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Storage'] },
  { path: '/admin/settings/support', label: 'Helpdesk', icon: LifeBuoy, section: 'admin', moduleKey: 'support_admin', navArea: 'configuration', navGroup: 'Usługi', navOrder: 50, searchable: true, requiresAdmin: true, requiredPermissions: ['support.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Helpdesk'] },
  { path: '/admin/settings/ads', label: 'Reklamy', icon: BadgeDollarSign, section: 'admin', moduleKey: 'ads_admin', navArea: 'configuration', navGroup: 'Usługi', navOrder: 60, searchable: true, requiresAdmin: true, requiredPermissions: ['ads.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Reklamy'] },
  { path: '/admin/settings/surveys', label: 'Ankiety', icon: ClipboardCheck, section: 'admin', moduleKey: 'surveys_admin', navArea: 'configuration', navGroup: 'Usługi', navOrder: 70, searchable: true, requiresAdmin: true, requiredPermissions: ['surveys.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Ankiety'] },
  { path: '/admin/settings/widgetlab', label: 'WidgetLab', icon: Boxes, section: 'admin', moduleKey: 'widgetlab_admin', navArea: 'configuration', navGroup: 'Integracje', navOrder: 10, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'WidgetLab'] },
  { path: '/admin/settings/analytics', label: 'Analityka', icon: BarChart3, section: 'admin', moduleKey: 'analytics_admin', navArea: 'configuration', navGroup: 'Integracje', navOrder: 20, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Analityka'] },
  { path: '/admin/settings/payments', label: 'Płatności', icon: CreditCard, section: 'admin', moduleKey: 'payments_admin', navArea: 'configuration', navGroup: 'Płatności', navOrder: 10, searchable: true, requiresAdmin: true, requiredPermissions: ['payments.manage'], breadcrumbs: ['Admin', 'Ustawienia', 'Płatności'] },
  { path: '/admin/settings/subscriptions', label: 'Subskrypcje / Plany', icon: BadgeCheck, section: 'admin', moduleKey: 'subscriptions_admin', navArea: 'configuration', navGroup: 'Płatności', navOrder: 20, searchable: true, requiresAdmin: true, requiredPermissions: ['subscriptions.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Subskrypcje'] },

  { path: '/admin/landing', label: 'Strona główna', icon: Globe, section: 'admin', navArea: 'content', navGroup: 'Strona główna', navOrder: 10, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Strona główna'] },
  { path: '/admin/blog', label: 'Blog', icon: FileText, section: 'admin', navArea: 'content', navGroup: 'Blog', navOrder: 10, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Blog'] },
  { path: '/admin/blog/categories', label: 'Kategorie bloga', icon: FolderOpen, section: 'admin', navArea: 'content', navGroup: 'Blog', navOrder: 20, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Blog', 'Kategorie'] },
  { path: '/admin/blog/:id', label: 'Edytor wpisu', section: 'admin', navArea: 'content', sidebarVisible: false, searchable: false, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Blog', 'Edycja'] },
  { path: '/admin/menu', label: 'Menu', icon: Navigation, section: 'admin', navArea: 'content', navGroup: 'Nawigacja', navOrder: 10, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Menu'] },
  { path: '/admin/newsletter', label: 'Newsletter', icon: Mail, section: 'admin', navArea: 'content', navGroup: 'Komunikacja', navOrder: 10, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Newsletter'] },
  { path: '/admin/contact-submissions', label: 'Zgłoszenia kontaktowe', icon: MessageSquare, section: 'admin', navArea: 'content', navGroup: 'Komunikacja', navOrder: 20, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Zgłoszenia'] },
  { path: '/admin/reviews', label: 'Opinie użytkowników', icon: MessageSquare, section: 'admin', navArea: 'content', navGroup: 'Komunikacja', navOrder: 30, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Opinie'] },
  { path: '/admin/section-templates', label: 'Szablony sekcji', icon: FileText, section: 'admin', navArea: 'content', navGroup: 'Budowa strony', navOrder: 10, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Szablony sekcji'] },
  { path: '/admin/export-import', label: 'Export / Import', icon: Database, section: 'admin', navArea: 'content', navGroup: 'Budowa strony', navOrder: 20, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Export / Import'] },
  { path: '/admin/redirects', label: 'Przekierowania 301', icon: Navigation, section: 'admin', navArea: 'content', navGroup: 'Budowa strony', navOrder: 30, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Przekierowania'] },
  { path: '/admin/error-pages', label: 'Strony błędów', icon: AlertTriangle, section: 'admin', navArea: 'content', navGroup: 'Budowa strony', navOrder: 40, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Strony błędów'] },
  { path: '/admin/announcement-bar', label: 'Pasek ogłoszeń', icon: Megaphone, section: 'admin', navArea: 'content', navGroup: 'Budowa strony', navOrder: 50, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Pasek ogłoszeń'] },
  { path: '/admin/custom-forms', label: 'Formularze niestandardowe', icon: ClipboardCheck, section: 'admin', navArea: 'content', navGroup: 'Budowa strony', navOrder: 60, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Formularze'] },
  { path: '/admin/reusable-blocks', label: 'Bloki wielokrotnego użytku', icon: Boxes, section: 'admin', navArea: 'content', navGroup: 'Budowa strony', navOrder: 70, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Bloki'] },
  { path: '/admin/content-calendar', label: 'Kalendarz publikacji', icon: Calendar, section: 'admin', navArea: 'content', navGroup: 'Planowanie', navOrder: 10, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Kalendarz'] },
  { path: '/admin/page-statistics', label: 'Statystyki strony', icon: BarChart3, section: 'admin', navArea: 'content', navGroup: 'Analityka', navOrder: 10, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Statystyki'] },
  { path: '/admin/section-analytics', label: 'Analityka sekcji', icon: BarChart3, section: 'admin', navArea: 'content', navGroup: 'Analityka', navOrder: 20, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Analityka sekcji'] },

  { path: '/admin/tools/prompt-generator', label: 'Generator promptów AI', icon: WandSparkles, section: 'admin', navArea: 'tools', navGroup: 'Generatory AI', navOrder: 10, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Narzędzia', 'Generator promptów'] },
  { path: '/admin/tools/social-preview', label: 'Podgląd Social Media', icon: Search, section: 'admin', navArea: 'tools', navGroup: 'Podglądy', navOrder: 10, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Narzędzia', 'Podgląd Social Media'] },
  { path: '/admin/tools/ai-seo', label: 'Analiza SEO z AI', icon: Bot, section: 'admin', navArea: 'tools', navGroup: 'Generatory AI', navOrder: 20, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Narzędzia', 'Analiza SEO AI'] },
  { path: '/admin/automations', label: 'Automatyzacje webhook', icon: Webhook, section: 'admin', navArea: 'tools', navGroup: 'Automatyzacja', navOrder: 10, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Automatyzacje'] },
  { path: '/admin/live-chat', label: 'Live Chat', icon: MessageSquare, section: 'admin', navArea: 'tools', navGroup: 'Komunikacja', navOrder: 10, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Live Chat'] },
  { path: '/admin/settings/widgetlab/library', label: 'Biblioteka UI', icon: Boxes, section: 'admin', moduleKey: 'widgetlab_admin', navArea: 'tools', navGroup: 'UI', navOrder: 10, searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'WidgetLab', 'Biblioteka UI'] },
];

export const getRouteMeta = (path: string) =>
  APP_ROUTES
    .filter((route) => path === route.path || path.startsWith(`${route.path}/`))
    .sort((a, b) => b.path.length - a.path.length)[0];
