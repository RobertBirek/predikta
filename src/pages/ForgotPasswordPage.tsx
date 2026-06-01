import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2 } from 'lucide-react';
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from '@/components/ui/form';
import { useBrandingLogo } from '@/hooks/useBrandingLogo';
import { emailSchema } from '@/features/shared/forms/schemas';
import { notify, MSG } from '@/features/shared/helpers/messages';

const forgotSchema = z.object({ email: emailSchema });
type ForgotForm = z.infer<typeof forgotSchema>;

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [sentEmail, setSentEmail] = useState('');

  const form = useForm<ForgotForm>({ resolver: zodResolver(forgotSchema), defaultValues: { email: '' } });

  const handleReset = async (values: ForgotForm) => {
    const { error } = await supabase.auth.resetPasswordForEmail(values.email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) {
      notify.error(MSG.ACTION_ERROR, error.message);
    } else {
      setSentEmail(values.email);
      setSent(true);
    }
  };

  if (sent) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <Card className="w-full max-w-md text-center">
          <CardHeader>
            <CardTitle>Sprawdź email</CardTitle>
            <CardDescription>Wysłaliśmy link do resetowania hasła na {sentEmail}</CardDescription>
          </CardHeader>
          <CardFooter className="justify-center">
            <Link to="/login" className="text-primary hover:underline text-sm">Wróć do logowania</Link>
          </CardFooter>
        </Card>
      </div>
    );
  }

  const { horizontalLogo, squareLogo, appName } = useBrandingLogo();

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
          <CardTitle className="text-2xl">Reset hasła</CardTitle>
          <CardDescription>Podaj email powiązany z kontem</CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(handleReset)} noValidate className="space-y-4">
              <FormField control={form.control} name="email" render={({ field }) => (
                <FormItem><FormLabel>Email</FormLabel><FormControl><Input type="email" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Wyślij link resetujący
              </Button>
            </form>
          </Form>
        </CardContent>
        <CardFooter className="justify-center text-sm text-muted-foreground">
          <Link to="/login" className="text-primary hover:underline">Wróć do logowania</Link>
        </CardFooter>
      </Card>
    </div>
  );
}
