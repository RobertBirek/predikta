import type { LucideIcon } from 'lucide-react';
import {
  Bell,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  Info,
  LayoutDashboard,
  LifeBuoy,
  MessageSquare,
  Settings,
  User,
} from 'lucide-react';
import type {
  AppRouteMeta,
  AppSectionDefinition,
  UserNavAreaDefinition,
} from './route-config';

type AppExtensionRouteMeta = AppRouteMeta & {
  icon?: LucideIcon;
};

export const APP_EXTENSION_SECTIONS: AppSectionDefinition[] = [
  {
    key: 'user',
    label: 'Strefa użytkownika',
    searchHeading: 'Strefa użytkownika',
    rootPath: '/dashboard',
  },
  {
    key: 'business',
    label: 'Strefa biznesowa',
    searchHeading: 'Biznes',
    rootPath: '/business',
  },
];

export const APP_EXTENSION_USER_NAV_AREAS: UserNavAreaDefinition[] = [
  { key: 'overview', label: 'Przegląd', shortLabel: 'Start' },
  { key: 'account', label: 'Konto użytkownika', shortLabel: 'Konto' },
  { key: 'settings', label: 'Ustawienia użytkownika', shortLabel: 'Ustawienia' },
];

export const APP_EXTENSION_ROUTES: AppExtensionRouteMeta[] = [
  {
    path: '/dashboard',
    label: 'Panel',
    icon: LayoutDashboard,
    section: 'user',
    moduleKey: 'dashboard',
    navGroup: 'Start',
    userNavArea: 'overview',
    userNavOrder: 10,
    searchable: true,
  },
  {
    path: '/notifications',
    label: 'Powiadomienia',
    icon: Bell,
    section: 'user',
    navGroup: 'Na bieżąco',
    userNavArea: 'overview',
    userNavOrder: 20,
    searchable: true,
  },
  {
    path: '/logs',
    label: 'Logi aktywności',
    icon: ClipboardList,
    section: 'user',
    navGroup: 'Na bieżąco',
    userNavArea: 'overview',
    userNavOrder: 30,
    searchable: true,
  },
  {
    path: '/profile',
    label: 'Profil',
    icon: User,
    section: 'user',
    navGroup: 'Profil i dane',
    userNavArea: 'account',
    userNavOrder: 10,
    searchable: true,
  },
  {
    path: '/settings',
    label: 'Ustawienia',
    icon: Settings,
    section: 'user',
    navGroup: 'Personalizacja',
    userNavArea: 'settings',
    userNavOrder: 10,
    searchable: true,
  },
  {
    path: '/payments',
    label: 'Płatności',
    icon: CreditCard,
    section: 'user',
    moduleKey: 'payments',
    navGroup: 'Plan i rozliczenia',
    userNavArea: 'account',
    userNavOrder: 20,
    searchable: true,
  },
  {
    path: '/support',
    label: 'Pomoc',
    icon: LifeBuoy,
    section: 'user',
    moduleKey: 'support',
    navGroup: 'Kontakt i opinie',
    userNavArea: 'account',
    userNavOrder: 30,
    searchable: true,
  },
  {
    path: '/surveys',
    label: 'Ankiety',
    icon: ClipboardCheck,
    section: 'user',
    moduleKey: 'surveys',
    navGroup: 'Kontakt i opinie',
    userNavArea: 'account',
    userNavOrder: 40,
    searchable: true,
  },
  {
    path: '/opinie',
    label: 'Moja opinia',
    icon: MessageSquare,
    section: 'user',
    navGroup: 'Kontakt i opinie',
    userNavArea: 'account',
    userNavOrder: 50,
    searchable: true,
  },
  {
    path: '/about',
    label: 'O aplikacji',
    icon: Info,
    section: 'user',
    navGroup: 'O systemie',
    userNavArea: 'settings',
    userNavOrder: 20,
    searchable: true,
  },
];
