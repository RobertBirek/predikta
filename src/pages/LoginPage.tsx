import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2 } from 'lucide-react';
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from '@/components/ui/form';
import { PublicLegalLinks } from '@/components/PublicLegalLinks';
import { useBrandingLogo } from '@/hooks/useBrandingLogo';
import { PasswordInput } from '@/components/PasswordInput';
import { isProfileAllowedToLogin } from '@/lib/authLoginGuards';
import { getOAuthProviderMeta, type OAuthProviderMeta } from '@/lib/oauthProviders';
import { emailSchema, requiredString } from '@/features/shared/forms/schemas';
import { notify } from '@/features/shared/helpers/messages';

const loginSchema = z.object({ email: emailSchema, password: requiredString('Hasło') });
type LoginForm = z.infer<typeof loginSchema>;

function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
    </svg>
  );
}

export default function LoginPage() {
  const navigate = useNavigate();
  const [oauthProviders, setOauthProviders] = useState<string[]>([]);
  const [oauthLoading, setOauthLoading] = useState(true);

  const form = useForm<LoginForm>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } });

  useEffect(() => {
    const errorParam = new URLSearchParams(window.location.search).get('error');
    if (errorParam) {
      notify.error('Błąd logowania', 'Wystąpił problem z logowaniem przez zewnętrznego dostawcę.');
    }

    const fetchOAuthProviders = async () => {
      try {
        const { data } = await supabase
          .from('auth_providers_safe' as never)
          .select('provider_name, is_enabled, provider_type')
          .order('display_order');
        if (data) {
          const enabled = (data as Array<{ provider_name: string; is_enabled: boolean; provider_type: string }>)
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

  const handleLogin = async (values: LoginForm) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email: values.email, password: values.password });
    if (error) {
      notify.error('Błąd logowania', error.message);
      return;
    }

    // Check if account is active
    if (data.user) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('account_status, deleted_at')
        .eq('user_id', data.user.id)
        .single();

      if (!isProfileAllowedToLogin(profile)) {
        await supabase.auth.signOut();
        notify.error('Konto nieaktywne', 'Twoje konto zostało dezaktywowane. Skontaktuj się z administratorem.');
        return;
      }
    }

    navigate('/dashboard');
  };

  const handleOAuthLogin = async (meta: OAuthProviderMeta) => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: meta.supabaseProvider,
      options: { redirectTo: window.location.origin + '/dashboard' },
    });
    if (error) {
      notify.error('Błąd logowania', error.message);
    }
  };

  const { horizontalLogo, squareLogo, appName } = useBrandingLogo();

  const enabledOAuthMetas = oauthProviders
    .map((name) => getOAuthProviderMeta(name))
    .filter((m): m is OAuthProviderMeta => m !== undefined);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-3">
            {horizontalLogo ? (
              <img src={horizontalLogo} alt={appName} className="h-10 object-contain" loading="lazy" />
            ) : squareLogo ? (
              <img src={squareLogo} alt={appName} className="h-12 w-12 object-contain" loading="lazy" />
            ) : (
              <div className="h-12 w-12 rounded-lg bg-primary flex items-center justify-center text-primary-foreground font-bold text-xl">
                {appName?.charAt(0) || "S"}
              </div>
            )}
          </div>
          <CardTitle className="text-2xl">Zaloguj się</CardTitle>
          <CardDescription>Wprowadź dane logowania</CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(handleLogin)} noValidate className="space-y-4">
              <FormField control={form.control} name="email" render={({ field }) => (
                <FormItem>
                  <FormLabel>Email</FormLabel>
                  <FormControl><Input type="email" placeholder="jan@example.com" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="password" render={({ field }) => (
                <FormItem>
                  <FormLabel>Hasło</FormLabel>
                  <FormControl><PasswordInput placeholder="••••••••" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Zaloguj się
              </Button>
            </form>
          </Form>

          {!oauthLoading && enabledOAuthMetas.length > 0 && (
            <div className="mt-4">
              <div className="relative my-4">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-background px-2 text-muted-foreground">lub</span>
                </div>
              </div>
              <div className="space-y-2">
                {enabledOAuthMetas.map((meta) => (
                  <Button
                    key={meta.providerName}
                    variant="outline"
                    className="w-full gap-2"
                    onClick={() => handleOAuthLogin(meta)}
                  >
                    <GoogleIcon />
                    {meta.label}
                  </Button>
                ))}
              </div>
            </div>
          )}
          <PublicLegalLinks placement="auth" className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-muted-foreground" />
        </CardContent>
        <CardFooter className="flex flex-col gap-2 text-sm text-muted-foreground">
          <Link to="/register" className="text-primary hover:underline">Nie masz konta? Zarejestruj się</Link>
          <Link to="/forgot-password" className="text-primary hover:underline">Zapomniałeś hasła?</Link>
          <PublicLegalLinks placement="frontpage" />
        </CardFooter>
      </Card>
    </div>
  );
}
