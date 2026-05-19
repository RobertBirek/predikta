import { Apple, Github, KeyRound, Network } from 'lucide-react';
import { LoginMethodCard } from './LoginMethodCard';

const COMING_SOON = [
  {
    key: 'apple',
    name: 'Apple',
    typeLabel: 'oauth',
    icon: <Apple className="h-4 w-4" />,
    description: 'Logowanie kontem Apple ID. Wymaga konfiguracji Sign in with Apple.',
  },
  {
    key: 'microsoft',
    name: 'Microsoft / Azure AD',
    typeLabel: 'oauth',
    icon: <KeyRound className="h-4 w-4" />,
    description: 'Logowanie kontem Microsoft 365 / Azure AD.',
  },
  {
    key: 'github',
    name: 'GitHub',
    typeLabel: 'oauth',
    icon: <Github className="h-4 w-4" />,
    description: 'Logowanie kontem GitHub — przydatne dla zespołów technicznych.',
  },
  {
    key: 'oidc',
    name: 'Generic OIDC / Keycloak',
    typeLabel: 'oidc',
    icon: <Network className="h-4 w-4" />,
    description:
      'Dowolny dostawca OpenID Connect (Keycloak, Authentik, Auth0). Wymaga rozszerzenia konfiguracji GoTrue.',
  },
];

export function ComingSoonProviders() {
  return (
    <div className="space-y-2">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">Inni dostawcy</p>
      {COMING_SOON.map((p) => (
        <LoginMethodCard
          key={p.key}
          icon={p.icon}
          name={p.name}
          typeLabel={p.typeLabel}
          description={p.description}
          enabled={false}
          comingSoon
        />
      ))}
    </div>
  );
}
