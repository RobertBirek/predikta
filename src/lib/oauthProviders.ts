export type OAuthProviderMeta = {
  providerName: string;
  supabaseProvider: 'google' | 'github' | 'azure' | 'gitlab';
  label: string;
  iconKey: 'google';
  requiresEnvConfig: boolean;
};

const OAUTH_PROVIDERS: OAuthProviderMeta[] = [
  {
    providerName: 'google',
    supabaseProvider: 'google',
    label: 'Zaloguj przez Google',
    iconKey: 'google',
    requiresEnvConfig: true,
  },
  // Przyszłe providery (niezaimplementowane — wymagają konfiguracji GoTrue):
  // { providerName: 'github', supabaseProvider: 'github', label: 'Zaloguj przez GitHub', iconKey: 'google', requiresEnvConfig: true },
  // { providerName: 'azure', supabaseProvider: 'azure', label: 'Zaloguj przez Microsoft', iconKey: 'google', requiresEnvConfig: true },
  // { providerName: 'gitlab', supabaseProvider: 'gitlab', label: 'Zaloguj przez GitLab', iconKey: 'google', requiresEnvConfig: true },
];

export function getOAuthProviderMeta(providerName: string): OAuthProviderMeta | undefined {
  return OAUTH_PROVIDERS.find((p) => p.providerName === providerName);
}
