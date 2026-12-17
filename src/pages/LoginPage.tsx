import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CardContent, CardFooter } from "@/components/ui/card";
import { Loader2 } from "lucide-react";
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form";
import { PublicLegalLinks } from "@/components/PublicLegalLinks";
import { useBrandingLogo } from "@/hooks/useBrandingLogo";
import { PrediktaMark } from "@/components/brand/PrediktaLogo";
import { PasswordInput } from "@/components/PasswordInput";
import { isProfileAllowedToLogin } from "@/lib/authLoginGuards";
import { getOAuthProviderMeta, type OAuthProviderMeta } from "@/lib/oauthProviders";
import { getOAuthIcon } from "@/components/auth/OAuthIcons";
import AuthCardLayout from "@/components/auth/AuthCardLayout";
import { emailSchema, requiredString } from "@/features/shared/forms/schemas";
import { notify } from "@/features/shared/helpers/messages";
import { loginViaApi } from "@/lib/authApi";

const loginSchema = z.object({ email: emailSchema, password: requiredString("Hasło") });
type LoginForm = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const navigate = useNavigate();
  const [oauthProviders, setOauthProviders] = useState<string[]>([]);
  const [oauthLoading, setOauthLoading] = useState(true);
  const { horizontalLogo, squareLogo, appName } = useBrandingLogo();

  const form = useForm<LoginForm>({ resolver: zodResolver(loginSchema), defaultValues: { email: "", password: "" } });

  useEffect(() => {
    const errorParam = new URLSearchParams(window.location.search).get("error");
    if (errorParam) {
      notify.error("Błąd logowania", "Wystąpił problem z logowaniem przez zewnętrznego dostawcę.");
    }

    const fetchOAuthProviders = async () => {
      try {
        const { data } = await supabase
          .from("auth_providers_safe" as never)
          .select("provider_name, is_enabled, provider_type")
          .order("display_order");
        if (data) {
          const enabled = (data as Array<{ provider_name: string; is_enabled: boolean; provider_type: string }>)
            .filter((p) => p.provider_type === "oauth" && p.is_enabled)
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
    try {
      const { user } = await loginViaApi({ email: values.email, password: values.password });

      if (user) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("account_status, deleted_at")
          .eq("user_id", user.id)
          .single();

        if (!isProfileAllowedToLogin(profile)) {
          await supabase.auth.signOut();
          notify.error("Konto nieaktywne", "Twoje konto nie jest aktywne. Skontaktuj się z administratorem.");
          return;
        }
      }

      navigate("/dashboard");
    } catch (error) {
      notify.error("Błąd logowania", error instanceof Error ? error.message : "Nie udało się zalogować.");
    }
  };

  const handleOAuthLogin = async (meta: OAuthProviderMeta) => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: meta.supabaseProvider,
      options: { redirectTo: window.location.origin + "/dashboard" },
    });
    if (error) {
      notify.error("Błąd logowania", error.message);
    }
  };

  const enabledOAuthMetas = oauthProviders
    .map((name) => getOAuthProviderMeta(name))
    .filter((m): m is OAuthProviderMeta => m !== undefined);

  return (
    <AuthCardLayout>
      <div className="text-center">
        <div className="flex justify-center mb-4">
          {horizontalLogo ? (
            <img src={horizontalLogo} alt={appName} className="h-10 object-contain" loading="lazy" />
          ) : squareLogo ? (
            <img src={squareLogo} alt={appName} className="h-12 w-12 object-contain" loading="lazy" />
          ) : (
            <PrediktaMark size={48} alt={appName} />
          )}
        </div>
        <h1 className="text-3xl font-bold tracking-wide">Zaloguj się</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {appName ? `Witaj ponownie w ${appName}` : "Wprowadź dane logowania"}
        </p>
      </div>

      <CardContent className="px-0 pt-6">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleLogin)} noValidate className="space-y-4">
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Email</FormLabel>
                  <FormControl>
                    <Input type="email" autoComplete="username" placeholder="jan@example.com" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Hasło</FormLabel>
                  <FormControl>
                    <PasswordInput autoComplete="current-password" placeholder="••••••••" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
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
                <span className="bg-card px-2 text-muted-foreground">lub</span>
              </div>
            </div>
            <div className="space-y-2">
              {enabledOAuthMetas.map((meta) => {
                const Icon = getOAuthIcon(meta);
                return (
                  <Button
                    key={meta.providerName}
                    variant="outline"
                    className="w-full gap-2"
                    onClick={() => handleOAuthLogin(meta)}
                  >
                    <Icon />
                    {meta.label}
                  </Button>
                );
              })}
            </div>
          </div>
        )}

        <PublicLegalLinks
          placement="auth"
          className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-muted-foreground"
        />
      </CardContent>

      <CardFooter className="flex-col gap-2 px-0 pb-0 pt-2 text-sm text-muted-foreground">
        <Link to="/register" className="text-primary hover:underline">
          Nie masz konta? Zarejestruj się
        </Link>
        <Link to="/forgot-password" className="text-primary hover:underline">
          Zapomniałeś hasła?
        </Link>
      </CardFooter>
    </AuthCardLayout>
  );
}
