import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2 } from "lucide-react";
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form";
import { useBrandingLogo } from "@/hooks/useBrandingLogo";
import { PrediktaMark } from "@/components/brand/PrediktaLogo";
import { PasswordStrengthMeter } from "@/components/PasswordStrengthMeter";
import { PasswordInput } from "@/components/PasswordInput";
import { passwordWithConfirm } from "@/features/shared/forms/schemas";
import { notify, MSG } from "@/features/shared/helpers/messages";

type ResetForm = z.infer<typeof passwordWithConfirm>;

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const { horizontalLogo, squareLogo, appName } = useBrandingLogo();

  const form = useForm<ResetForm>({
    resolver: zodResolver(passwordWithConfirm),
    defaultValues: { password: "", confirmPassword: "" },
  });
  const passwordValue = form.watch("password");

  useEffect(() => {
    // Check for recovery token in URL
    const hashParams = new URLSearchParams(window.location.hash.substring(1));
    if (hashParams.get("type") === "recovery") {
      setReady(true);
    } else {
      // Also check if user already has a session from the recovery link
      supabase.auth.getSession().then(({ data }) => {
        if (data.session) setReady(true);
      });
    }
  }, []);

  const handleSubmit = async (values: ResetForm) => {
    const { error } = await supabase.auth.updateUser({ password: values.password });
    if (error) {
      notify.error(MSG.ACTION_ERROR, error.message);
    } else {
      notify.success(MSG.UPDATED, "Hasło zostało zmienione");
      navigate("/dashboard");
    }
  };

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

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
              <PrediktaMark size={48} alt={appName} />
            )}
          </div>
          <CardTitle className="text-2xl">Nowe hasło</CardTitle>
          <CardDescription>Ustaw nowe hasło do konta</CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(handleSubmit)} noValidate className="space-y-4">
              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Nowe hasło</FormLabel>
                    <FormControl>
                      <PasswordInput placeholder="Min. 8 znaków" {...field} />
                    </FormControl>
                    <PasswordStrengthMeter password={passwordValue} />
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="confirmPassword"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Potwierdź hasło</FormLabel>
                    <FormControl>
                      <PasswordInput {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Zmień hasło
              </Button>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
