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

export type AppRouteMeta = {
  path: string;
  label: string;
  icon?: LucideIcon;
  section: 'user' | 'admin';
  moduleKey?: string;
  navGroup?: string;
  searchable?: boolean;
  breadcrumbs?: string[];
  requiresAdmin?: boolean;
  requiredPermissions?: AppPermission[];
};

export const APP_ROUTES: AppRouteMeta[] = [
  { path: '/dashboard', label: 'Panel', icon: LayoutDashboard, section: 'user', moduleKey: 'dashboard', navGroup: 'Menu główne', searchable: true },
  { path: '/notifications', label: 'Powiadomienia', icon: Bell, section: 'user', navGroup: 'Menu główne', searchable: true },
  { path: '/logs', label: 'Logi aktywności', icon: ClipboardList, section: 'user', navGroup: 'Menu główne', searchable: true },
  { path: '/profile', label: 'Profil', icon: User, section: 'user', navGroup: 'Konto', searchable: true },
  { path: '/settings', label: 'Ustawienia', icon: Settings, section: 'user', navGroup: 'Konto', searchable: true },
  { path: '/payments', label: 'Płatności', icon: CreditCard, section: 'user', moduleKey: 'payments', navGroup: 'Konto', searchable: true },
  { path: '/support', label: 'Pomoc', icon: LifeBuoy, section: 'user', moduleKey: 'support', navGroup: 'Konto', searchable: true },
  { path: '/surveys', label: 'Ankiety', icon: ClipboardCheck, section: 'user', moduleKey: 'surveys', navGroup: 'Menu główne', searchable: true },
  { path: '/opinie', label: 'Moja opinia', icon: MessageSquare, section: 'user', navGroup: 'Konto', searchable: true },
  { path: '/about', label: 'O aplikacji', icon: Info, section: 'user', navGroup: 'Konto', searchable: true },

  { path: '/admin', label: 'Panel', icon: LayoutDashboard, section: 'admin', moduleKey: 'admin_dashboard', navGroup: 'Przegląd', searchable: true, requiresAdmin: true, breadcrumbs: ['Admin'] },
  { path: '/admin/modules', label: 'Moduły systemowe', icon: Settings, section: 'admin', moduleKey: 'modules_admin', navGroup: 'Przegląd', searchable: true, requiresAdmin: true, requiredPermissions: ['modules.read'], breadcrumbs: ['Admin', 'Moduły systemowe'] },
  { path: '/admin/profile', label: 'Profil admina', icon: User, section: 'admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, breadcrumbs: ['Admin', 'Profil admina'] },
  { path: '/admin/users', label: 'Użytkownicy', icon: Users, section: 'admin', navGroup: 'Zarządzanie', searchable: true, requiresAdmin: true, requiredPermissions: ['users.read'], breadcrumbs: ['Admin', 'Użytkownicy'] },
  { path: '/admin/groups', label: 'Grupy', icon: FolderOpen, section: 'admin', navGroup: 'Zarządzanie', searchable: true, requiresAdmin: true, requiredPermissions: ['groups.read'], breadcrumbs: ['Admin', 'Grupy'] },
  { path: '/admin/roles', label: 'Role', icon: Shield, section: 'admin', navGroup: 'Zarządzanie', searchable: true, requiresAdmin: true, requiredPermissions: ['roles.read'], breadcrumbs: ['Admin', 'Role'] },
  { path: '/admin/audit-log', label: 'Logi aktywności', icon: FileText, section: 'admin', navGroup: 'Zarządzanie', searchable: true, requiresAdmin: true, requiredPermissions: ['audit.read'], breadcrumbs: ['Admin', 'Logi aktywności'] },

  { path: '/admin/settings/company', label: 'Firma', icon: Building2, section: 'admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Firma'] },
  { path: '/admin/settings/branding', label: 'Branding', icon: Palette, section: 'admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Branding'] },
  { path: '/admin/settings/auth', label: 'Autoryzacja', icon: Lock, section: 'admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Autoryzacja'] },
  { path: '/admin/settings/registration', label: 'Rejestracja', icon: UserPlus, section: 'admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Rejestracja'] },
  { path: '/admin/settings/smtp', label: 'SMTP', icon: Mail, section: 'admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'SMTP'] },
  { path: '/admin/settings/email-outbox', label: 'Kolejka e-mail', icon: Inbox, section: 'admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Kolejka e-mail'] },
  { path: '/admin/settings/email-templates', label: 'Szablony email', icon: FileText, section: 'admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Szablony email'] },
  { path: '/admin/settings/legal', label: 'Dokumenty prawne', icon: FileCheck2, section: 'admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Dokumenty prawne'] },
  { path: '/admin/settings/maintenance', label: 'Konserwacja', icon: Construction, section: 'admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Konserwacja'] },
  { path: '/admin/settings/webhooks', label: 'Webhooks', icon: Webhook, section: 'admin', moduleKey: 'webhooks_admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Webhooks'] },
  { path: '/admin/settings/database', label: 'Baza danych', icon: Database, section: 'admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Baza danych'] },
  { path: '/admin/settings/widgetlab', label: 'WidgetLab', icon: Boxes, section: 'admin', moduleKey: 'widgetlab_admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'WidgetLab'] },
  { path: '/admin/settings/widgetlab/library', label: 'Biblioteka UI', icon: Boxes, section: 'admin', moduleKey: 'widgetlab_admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'WidgetLab', 'Biblioteka UI'] },
  { path: '/admin/settings/analytics', label: 'Analityka', icon: BarChart3, section: 'admin', moduleKey: 'analytics_admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Analityka'] },
  { path: '/admin/settings/payments', label: 'Płatności', icon: CreditCard, section: 'admin', moduleKey: 'payments_admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['payments.manage'], breadcrumbs: ['Admin', 'Ustawienia', 'Płatności'] },
  { path: '/admin/settings/subscriptions', label: 'Subskrypcje / Plany', icon: BadgeCheck, section: 'admin', moduleKey: 'subscriptions_admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['subscriptions.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Subskrypcje'] },
  { path: '/admin/settings/api', label: 'API', icon: KeyRound, section: 'admin', moduleKey: 'api_admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['api.keys.manage'], breadcrumbs: ['Admin', 'Ustawienia', 'API'] },
  { path: '/admin/settings/ai', label: 'AI', icon: Bot, section: 'admin', moduleKey: 'ai_admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['ai.providers.read'], breadcrumbs: ['Admin', 'Ustawienia', 'AI'] },
  { path: '/admin/settings/feature-flags', label: 'Flagi funkcji', icon: ToggleLeft, section: 'admin', moduleKey: 'feature_flags_admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['feature_flags.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Flagi funkcji'] },
  { path: '/admin/settings/announcements', label: 'Ogłoszenia', icon: Megaphone, section: 'admin', moduleKey: 'announcements_admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['announcements.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Ogłoszenia'] },
  { path: '/admin/settings/storage', label: 'Storage / Pliki', icon: HardDrive, section: 'admin', moduleKey: 'storage_admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['storage.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Storage'] },
  { path: '/admin/settings/jobs', label: 'Cron / Zadania', icon: Clock, section: 'admin', moduleKey: 'jobs_admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['jobs.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Zadania'] },
  { path: '/admin/settings/compliance', label: 'Zgody / RODO', icon: ShieldCheck, section: 'admin', moduleKey: 'compliance_admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['compliance.read'], breadcrumbs: ['Admin', 'Ustawienia', 'RODO'] },
  { path: '/admin/settings/support', label: 'Helpdesk', icon: LifeBuoy, section: 'admin', moduleKey: 'support_admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['support.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Helpdesk'] },
  { path: '/admin/settings/ads', label: 'Reklamy', icon: BadgeDollarSign, section: 'admin', moduleKey: 'ads_admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['ads.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Reklamy'] },
  { path: '/admin/settings/surveys', label: 'Ankiety', icon: ClipboardCheck, section: 'admin', moduleKey: 'surveys_admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['surveys.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Ankiety'] },

  { path: '/admin/blog', label: 'Blog', icon: FileText, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Blog'] },
  { path: '/admin/blog/categories', label: 'Kategorie bloga', icon: FolderOpen, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Blog', 'Kategorie'] },
  { path: '/admin/landing', label: 'Strona główna', icon: Globe, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Strona główna'] },
  { path: '/admin/menu', label: 'Menu', icon: Navigation, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Menu'] },
  { path: '/admin/newsletter', label: 'Newsletter', icon: Mail, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Newsletter'] },
  { path: '/admin/contact-submissions', label: 'Zgłoszenia kontaktowe', icon: MessageSquare, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Zgłoszenia'] },
  { path: '/admin/reviews', label: 'Opinie użytkowników', icon: MessageSquare, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Opinie'] },
  { path: '/admin/tools/prompt-generator', label: 'Generator promptów AI', icon: WandSparkles, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Narzędzia', 'Generator promptów'] },
  { path: '/admin/settings/seo', label: 'SEO', icon: Search, section: 'admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'SEO'] },
  { path: '/admin/settings/analytics', label: 'Analityka', icon: BarChart3, section: 'admin', navGroup: 'Konfiguracja', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Analityka'] },
  { path: '/admin/settings/cookies', label: 'Cookies / RODO', icon: ShieldCheck, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Cookies'] },
  { path: '/admin/section-templates', label: 'Szablony sekcji', icon: FileText, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Szablony sekcji'] },
  { path: '/admin/export-import', label: 'Export / Import', icon: Database, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Export / Import'] },
  { path: '/admin/redirects', label: 'Przekierowania 301', icon: Navigation, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Przekierowania'] },
  { path: '/admin/error-pages', label: 'Strony błędów', icon: AlertTriangle, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Strony błędów'] },
  { path: '/admin/announcement-bar', label: 'Pasek ogłoszeń', icon: Megaphone, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Pasek ogłoszeń'] },
  { path: '/admin/custom-forms', label: 'Formularze niestandardowe', icon: ClipboardCheck, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Formularze'] },
  { path: '/admin/section-analytics', label: 'Analityka sekcji', icon: BarChart3, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Analityka sekcji'] },
  { path: '/admin/tools/social-preview', label: 'Podgląd Social Media', icon: Search, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Narzędzia', 'Podgląd Social Media'] },
  { path: '/admin/automations', label: 'Automatyzacje webhook', icon: Webhook, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Automatyzacje'] },
  { path: '/admin/live-chat', label: 'Live Chat', icon: MessageSquare, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Live Chat'] },
  { path: '/admin/reusable-blocks', label: 'Bloki wielokrotnego użytku', icon: Boxes, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Bloki'] },
  { path: '/admin/tools/ai-seo', label: 'Analiza SEO z AI', icon: Bot, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Narzędzia', 'Analiza SEO AI'] },
  { path: '/admin/page-statistics', label: 'Statystyki strony', icon: BarChart3, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Statystyki'] },
  { path: '/admin/content-calendar', label: 'Kalendarz publikacji', icon: Calendar, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Kalendarz'] },
  { path: '/admin/settings/auto-reply', label: 'Auto-reply', icon: Mail, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Auto-reply'] },
  { path: '/admin/settings/section-animations', label: 'Animacje sekcji', icon: BarChart3, section: 'admin', navGroup: 'Strona WWW', searchable: true, requiresAdmin: true, requiredPermissions: ['settings.read'], breadcrumbs: ['Admin', 'Ustawienia', 'Animacje'] },
];

export const getRouteMeta = (path: string) =>
  APP_ROUTES
    .filter((route) => path === route.path || path.startsWith(`${route.path}/`))
    .sort((a, b) => b.path.length - a.path.length)[0];
