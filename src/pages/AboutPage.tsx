import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Info, GitCommit, Calendar, Shield, Bell, Users, FileText, BarChart3, Download, Key } from 'lucide-react';

const APP_VERSION = '1.2.0';

const changelog = [
  {
    version: '1.2.0',
    date: '2026-04-03',
    icon: Key,
    changes: [
      'Uwierzytelnianie dwuskładnikowe (2FA/MFA) z TOTP',
      'Przełącznik 2FA w ustawieniach autoryzacji admina',
      'Strona powiadomień z filtrowaniem i paginacją',
      'Strona ustawień użytkownika (sesje, OAuth, preferencje)',
    ],
  },
  {
    version: '1.1.0',
    date: '2026-04-03',
    icon: Bell,
    changes: [
      'System powiadomień in-app z obsługą czasu rzeczywistego',
      'Automatyczne powiadomienia przy zmianach ról, statusu i grup',
      'Ikona dzwonka z licznikiem nieprzeczytanych',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-04-02',
    icon: BarChart3,
    changes: [
      'Logi aktywności (Audit Log) z filtrowaniem',
      'Dashboard admina z wykresami rejestracji i rozkładu ról',
      'Eksport użytkowników do CSV',
    ],
  },
  {
    version: '0.9.0',
    date: '2026-04-01',
    icon: Users,
    changes: [
      'Panel administracyjny: zarządzanie użytkownikami, grupami, rolami',
      'System brandingu z podglądem na żywo (light/dark)',
      'Konfiguracja SMTP i szablonów email',
      'Ustawienia rejestracji i dostawców auth',
    ],
  },
  {
    version: '0.5.0',
    date: '2026-03-28',
    icon: Shield,
    changes: [
      'Autentykacja: logowanie, rejestracja, reset hasła, Google OAuth',
      'Profil użytkownika z edycją danych i avatarem',
      'Motyw jasny/ciemny/systemowy',
      'Row Level Security na wszystkich tabelach',
    ],
  },
];

export default function AboutPage() {
  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold">O aplikacji</h1>
        <p className="text-muted-foreground text-sm">Informacje o wersji i historia zmian</p>
      </div>

      {/* App info */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Info className="h-5 w-5" /> Informacje
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-sm text-muted-foreground">Wersja</p>
              <p className="font-mono font-medium">{APP_VERSION}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Środowisko</p>
              <p className="font-medium">Produkcja</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Framework</p>
              <p className="font-medium">React + Vite + TypeScript</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Backend</p>
              <p className="font-medium">Lovable Cloud</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Changelog */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <GitCommit className="h-5 w-5" /> Historia zmian
          </CardTitle>
          <CardDescription>Najnowsze aktualizacje i funkcje</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-6">
            {changelog.map((release, idx) => (
              <div key={release.version}>
                <div className="flex items-center gap-3 mb-2">
                  <Badge variant={idx === 0 ? 'default' : 'secondary'} className="font-mono">
                    v{release.version}
                  </Badge>
                  <span className="text-xs text-muted-foreground flex items-center gap-1">
                    <Calendar className="h-3 w-3" /> {release.date}
                  </span>
                  {idx === 0 && (
                    <Badge variant="outline" className="text-xs">Najnowsza</Badge>
                  )}
                </div>
                <ul className="space-y-1 ml-1">
                  {release.changes.map((change, i) => (
                    <li key={i} className="text-sm text-muted-foreground flex items-start gap-2">
                      <release.icon className="h-3.5 w-3.5 mt-0.5 shrink-0 text-muted-foreground/60" />
                      {change}
                    </li>
                  ))}
                </ul>
                {idx < changelog.length - 1 && <Separator className="mt-4" />}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
