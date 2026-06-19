import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useBrandingLogo } from '@/hooks/useBrandingLogo';
import { PasswordInput } from '@/components/PasswordInput';
import { isProfileAllowedToLogin } from '@/lib/authLoginGuards';
import { getOAuthProviderMeta, type OAuthProviderMeta } from '@/lib/oauthProviders';
import { getOAuthIcon } from '@/components/auth/OAuthIcons';
import { Loader2 } from 'lucide-react';
import { notify } from '@/features/shared/helpers/messages';

type LoginFormContent = {
  headline?: string;
  description?: string;
  buttonText?: string;
  redirectPath?: string;
};

export default function LoginFormSection({
  content,
  className,
}: {
  content: Record<string, unknown>;
  className?: string;
}) {
  const c = content as unknown as LoginFormContent;
  const navigate = useNavigate();
  const { horizontalLogo, squareLogo, appName } = useBrandingLogo();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [oauthProviders, setOauthProviders] = useState<string[]>([]);
  const [oauthLoading, setOauthLoading] = useState(true);

  const headline = c.headline || 'Zaloguj się';
  const buttonText = c.buttonText || 'Zaloguj się';
  const redirectPath = c.redirectPath || '/dashboard';

  useEffect(() => {
    const fetchOAuthProviders = async () => {
      try {
        const { data } = await supabase
          .from('auth_providers_safe' as never)
          .select('provider_name, is_enabled, provider_type')
          .order('display_order');
        if (data) {
          const enabled = (
            data as Array<{ provider_name: string; is_enabled: boolean; provider_type: string }>
          )
            .filter((p) => p.provider_type === 'oauth' && p.is_enabled)
            .map((p) => p.provider_name);
          setOauthProviders(enabled);
        }
      } finally {
        setOauthLoading(false);
      }
    };
    fetchOAuthProviders();
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;

    setLoading(true);
    setError('');

    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError) {
        setError(signInError.message);
        return;
      }

      if (data.user) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('account_status, deleted_at')
          .eq('user_id', data.user.id)
          .single();

        if (!isProfileAllowedToLogin(profile)) {
          await supabase.auth.signOut();
          setError('Twoje konto zostało dezaktywowane. Skontaktuj się z administratorem.');
          return;
        }
      }

      navigate(redirectPath);
    } catch {
      setError('Wystąpił nieoczekiwany błąd. Spróbuj ponownie.');
    } finally {
      setLoading(false);
    }
  };

  const handleOAuthLogin = async (meta: OAuthProviderMeta) => {
    const { error: signInError } = await supabase.auth.signInWithOAuth({
      provider: meta.supabaseProvider,
      options: { redirectTo: window.location.origin + redirectPath },
    });
    if (signInError) {
      notify.error('Błąd logowania', signInError.message);
    }
  };

  const enabledOAuthMetas = oauthProviders
    .map((name) => getOAuthProviderMeta(name))
    .filter((m): m is OAuthProviderMeta => m !== undefined);

  return (
    <section className={`py-16 ${className ?? ''}`}>
      <div className="container mx-auto max-w-md px-4">
        <div className="text-center">
          <div className="flex justify-center mb-4">
            {horizontalLogo ? (
              <img src={horizontalLogo} alt={appName} className="h-10 object-contain" loading="lazy" />
            ) : squareLogo ? (
              <img src={squareLogo} alt={appName} className="h-12 w-12 object-contain" loading="lazy" />
            ) : (
              <div className="h-12 w-12 rounded-xl bg-primary flex items-center justify-center text-primary-foreground font-bold text-xl tracking-tight">
                {appName?.charAt(0) || 'A'}
              </div>
            )}
          </div>
          <h2 className="text-3xl font-bold tracking-wide">{headline}</h2>
          {c.description && (
            <p className="mt-1 text-sm text-muted-foreground">{c.description}</p>
          )}
        </div>

        <form onSubmit={handleLogin} className="mt-8 space-y-4">
          <div>
            <label htmlFor="login-email" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 block mb-2">
              Email
            </label>
            <input
              id="login-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="jan@example.com"
              required
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
            />
          </div>
          <div>
            <label htmlFor="login-password" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 block mb-2">
              Hasło
            </label>
            <PasswordInput
              id="login-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              className="w-full"
            />
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center rounded-md bg-primary px-6 py-3 text-sm font-medium text-primary-foreground shadow transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {buttonText}
          </button>
        </form>

        {!oauthLoading && enabledOAuthMetas.length > 0 && (
          <div className="mt-6">
            <div className="relative mb-4">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-card px-2 text-muted-foreground">lub</span>
              </div>
            </div>
            <div className="space-y-2">
              {enabledOAuthMetas.map((meta) => {
                const Icon = getOAuthIcon(meta);
                return (
                  <button
                    key={meta.providerName}
                    type="button"
                    onClick={() => handleOAuthLogin(meta)}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-input bg-background px-6 py-3 text-sm font-medium shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground"
                  >
                    <Icon />
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-6 flex flex-col items-center gap-2 text-sm text-muted-foreground">
          <a href="/register" className="text-primary hover:underline">Nie masz konta? Zarejestruj się</a>
          <a href="/forgot-password" className="text-primary hover:underline">Zapomniałeś hasła?</a>
        </div>
      </div>
    </section>
  );
}
