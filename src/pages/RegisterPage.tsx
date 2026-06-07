import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2 } from 'lucide-react';
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from '@/components/ui/form';
import { PublicLegalLinks } from '@/components/PublicLegalLinks';
import { useBrandingLogo } from '@/hooks/useBrandingLogo';
import { PasswordStrengthMeter } from '@/components/PasswordStrengthMeter';
import { PasswordInput } from '@/components/PasswordInput';
import { emailSchema, strongPasswordSchema, requiredString } from '@/features/shared/forms/schemas';
import { notify } from '@/features/shared/helpers/messages';
import { acceptLegalDocuments, getPublishedLegalDocuments, legalDocumentPath, type LegalDocument } from '@/lib/legalDocumentsApi';

const registerSchema = z.object({
  firstName: requiredString('Imię'),
  lastName: requiredString('Nazwisko'),
  email: emailSchema,
  password: strongPasswordSchema,
  acceptLegal: z.boolean(),
});
type RegisterForm = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const [sent, setSent] = useState(false);
  const [sentEmail, setSentEmail] = useState('');
  const [requiredDocuments, setRequiredDocuments] = useState<LegalDocument[]>([]);
  const [legalLoading, setLegalLoading] = useState(true);

  const form = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: { firstName: '', lastName: '', email: '', password: '', acceptLegal: false },
  });
  const passwordValue = form.watch('password');

  useEffect(() => {
    let cancelled = false;
    const fetchLegalDocuments = async () => {
      try {
        const documents = (await getPublishedLegalDocuments()).filter((doc) => doc.is_required);
        if (!cancelled) setRequiredDocuments(documents);
      } catch {
        if (!cancelled) setRequiredDocuments([]);
      } finally {
        if (!cancelled) setLegalLoading(false);
      }
    };
    fetchLegalDocuments();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleRegister = async (values: RegisterForm) => {
    if (requiredDocuments.length > 0 && !values.acceptLegal) {
      form.setError('acceptLegal', { message: 'Akceptacja wymaganych dokumentów jest obowiązkowa' });
      return;
    }

    const acceptedLegalDocuments = requiredDocuments.map((doc) => ({
      document_key: doc.document_key,
      version: doc.version,
      accepted_at: new Date().toISOString(),
    }));

    const { data, error } = await supabase.auth.signUp({
      email: values.email,
      password: values.password,
      options: {
        data: { first_name: values.firstName, last_name: values.lastName, accepted_legal_documents: acceptedLegalDocuments },
        emailRedirectTo: window.location.origin,
      },
    });
    if (error) {
      notify.error('Błąd rejestracji', error.message);
    } else {
      if (data.user && data.session && requiredDocuments.length > 0) {
        try {
          await acceptLegalDocuments(data.user.id, requiredDocuments);
        } catch {
          // ProtectedRoute will require acceptance after first confirmed login if this best-effort write is not possible.
        }
      }
      setSentEmail(values.email);
      setSent(true);
      notify.success('Sprawdź swoją skrzynkę email aby potwierdzić konto');
    }
  };

  if (sent) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <Card className="w-full max-w-md text-center">
          <CardHeader>
            <CardTitle>Sprawdź email</CardTitle>
            <CardDescription>Wysłaliśmy link potwierdzający na {sentEmail}</CardDescription>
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
          <CardTitle className="text-2xl">Rejestracja</CardTitle>
          <CardDescription>Utwórz nowe konto</CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(handleRegister)} noValidate className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <FormField control={form.control} name="firstName" render={({ field }) => (
                  <FormItem><FormLabel>Imię</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                )} />
                <FormField control={form.control} name="lastName" render={({ field }) => (
                  <FormItem><FormLabel>Nazwisko</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                )} />
              </div>
              <FormField control={form.control} name="email" render={({ field }) => (
                <FormItem><FormLabel>Email</FormLabel><FormControl><Input type="email" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="password" render={({ field }) => (
                <FormItem>
                  <FormLabel>Hasło</FormLabel>
                  <FormControl><PasswordInput placeholder="Min. 8 znaków" {...field} /></FormControl>
                  <PasswordStrengthMeter password={passwordValue} />
                  <FormMessage />
                </FormItem>
              )} />
              {requiredDocuments.length > 0 && (
                <FormField control={form.control} name="acceptLegal" render={({ field }) => (
                  <FormItem>
                    <div className="flex items-start gap-3 rounded-md border p-3">
                      <FormControl>
                        <Checkbox checked={field.value} onCheckedChange={(checked) => field.onChange(checked === true)} />
                      </FormControl>
                      <div className="space-y-1 leading-none">
                        <FormLabel className="text-sm font-normal leading-5">
                          Akceptuję aktualne wersje dokumentów:{' '}
                          {requiredDocuments.map((doc, index) => (
                            <span key={doc.id}>
                              {index > 0 ? ', ' : ''}
                              <Link to={legalDocumentPath(doc.document_key)} target="_blank" className="text-primary underline underline-offset-4">
                                {doc.title}
                              </Link>
                            </span>
                          ))}
                          .
                        </FormLabel>
                        <FormMessage />
                      </div>
                    </div>
                  </FormItem>
                )} />
              )}
              <PublicLegalLinks placement="auth" />
              <Button type="submit" className="w-full" disabled={form.formState.isSubmitting || legalLoading}>
                {(form.formState.isSubmitting || legalLoading) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Zarejestruj się
              </Button>
            </form>
          </Form>
        </CardContent>
        <CardFooter className="justify-center text-sm text-muted-foreground">
          <div className="flex flex-col items-center gap-2">
            <Link to="/login" className="text-primary hover:underline">Masz konto? Zaloguj się</Link>
            <PublicLegalLinks placement="frontpage" />
          </div>
        </CardFooter>
      </Card>
    </div>
  );
}
