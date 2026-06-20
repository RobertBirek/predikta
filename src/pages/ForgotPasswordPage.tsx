import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CardContent, CardFooter, CardTitle } from '@/components/ui/card';
import { Loader2 } from 'lucide-react';
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from '@/components/ui/form';
import { useBrandingLogo } from '@/hooks/useBrandingLogo';
import { emailSchema } from '@/features/shared/forms/schemas';
import { notify, MSG } from '@/features/shared/helpers/messages';
import AuthCardLayout from '@/components/auth/AuthCardLayout';
import { forgotPasswordViaApi } from '@/lib/authApi';

const forgotSchema = z.object({ email: emailSchema });
type ForgotForm = z.infer<typeof forgotSchema>;

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [sentEmail, setSentEmail] = useState('');
  useBrandingLogo();

  const form = useForm<ForgotForm>({ resolver: zodResolver(forgotSchema), defaultValues: { email: '' } });

  const handleReset = async (values: ForgotForm) => {
    try {
      await forgotPasswordViaApi({
        email: values.email,
        redirectTo: `${window.location.origin}/reset-password`,
      });
      setSentEmail(values.email);
      setSent(true);
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : 'Nie udało się wysłać linku resetującego.');
    }
  };

  if (sent) {
    return (
      <AuthCardLayout>
        <div className="text-center">
          <CardTitle className="text-3xl font-bold tracking-wide">Sprawdź email</CardTitle>
          <p className="mt-2 text-sm text-muted-foreground">
            Wysłaliśmy link do resetowania hasła na <strong>{sentEmail}</strong>
          </p>
        </div>
        <CardFooter className="justify-center px-0 pt-6">
          <Link to="/login" className="text-primary hover:underline text-sm">Wróć do logowania</Link>
        </CardFooter>
      </AuthCardLayout>
    );
  }

  return (
    <AuthCardLayout>
      <div className="text-center">
        <CardTitle className="text-3xl font-bold tracking-wide">Reset hasła</CardTitle>
        <p className="mt-1 text-sm text-muted-foreground">Podaj email powiązany z kontem</p>
      </div>

      <CardContent className="px-0 pt-6">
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

      <CardFooter className="justify-center px-0 pb-0 pt-2 text-sm text-muted-foreground">
        <Link to="/login" className="text-primary hover:underline">Wróć do logowania</Link>
      </CardFooter>
    </AuthCardLayout>
  );
}
