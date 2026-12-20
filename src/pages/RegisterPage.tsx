import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { CardContent, CardFooter, CardTitle } from "@/components/ui/card";
import { Loader2 } from "lucide-react";
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form";
import { PublicLegalLinks } from "@/components/PublicLegalLinks";
import { useBrandingLogo } from "@/hooks/useBrandingLogo";
import { PrediktaMark } from "@/components/brand/PrediktaLogo";
import { PasswordStrengthMeter } from "@/components/PasswordStrengthMeter";
import { PasswordInput } from "@/components/PasswordInput";
import { emailSchema, strongPasswordSchema, requiredString } from "@/features/shared/forms/schemas";
import { notify } from "@/features/shared/helpers/messages";
import { ReadError } from "@/features/shared/ui/states/ErrorState";
import {
  acceptLegalDocuments,
  getPublishedLegalDocuments,
  legalDocumentPath,
  type LegalDocument,
} from "@/lib/legalDocumentsApi";
import AuthCardLayout from "@/components/auth/AuthCardLayout";
import { registerViaApi } from "@/lib/authApi";
import { isAdult } from "@/lib/adult";

const registerSchema = z.object({
  firstName: requiredString("Imię"),
  lastName: requiredString("Nazwisko"),
  email: emailSchema,
  password: strongPasswordSchema,
  acceptLegal: z.boolean(),
  ageConfirmed: z.boolean(),
  birthDate: z
    .string()
    .refine((value) => isAdult(value), "Rejestracja wymaga ukończonych 18 lat. Sprawdź datę urodzenia."),
});
type RegisterForm = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const [sent, setSent] = useState(false);
  const [sentEmail, setSentEmail] = useState("");
  const [requiredDocuments, setRequiredDocuments] = useState<LegalDocument[]>([]);
  const [legalLoading, setLegalLoading] = useState(true);
  const [legalError, setLegalError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { horizontalLogo, squareLogo, appName } = useBrandingLogo();

  const form = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      firstName: "",
      lastName: "",
      email: "",
      password: "",
      acceptLegal: false,
      ageConfirmed: false,
      birthDate: "",
    },
  });
  const passwordValue = form.watch("password");

  useEffect(() => {
    let cancelled = false;
    const fetchLegalDocuments = async () => {
      try {
        const documents = (await getPublishedLegalDocuments()).filter((doc) => doc.is_required);
        if (!cancelled) setRequiredDocuments(documents);
      } catch {
        if (!cancelled) setLegalError(true);
      } finally {
        if (!cancelled) setLegalLoading(false);
      }
    };
    fetchLegalDocuments();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const handleRegister = async (values: RegisterForm) => {
    if (legalLoading || legalError) return;
    if (requiredDocuments.length > 0 && !values.acceptLegal) {
      form.setError("acceptLegal", { message: "Akceptacja wymaganych dokumentów jest obowiązkowa" });
      return;
    }
    if (!values.ageConfirmed) {
      form.setError("ageConfirmed", { message: "Potwierdź, że masz ukończone 18 lat" });
      return;
    }

    const acceptedLegalDocuments = requiredDocuments.map((doc) => ({
      document_key: doc.document_key,
      version: doc.version,
      accepted_at: new Date().toISOString(),
    }));

    try {
      const { user, session } = await registerViaApi({
        firstName: values.firstName,
        lastName: values.lastName,
        email: values.email,
        password: values.password,
        ageConfirmed: values.ageConfirmed,
        birthDate: values.birthDate,
        origin: window.location.origin,
        acceptedLegalDocuments,
      });

      if (user && session && requiredDocuments.length > 0) {
        try {
          await acceptLegalDocuments(user.id, requiredDocuments);
        } catch {
          // ProtectedRoute will require acceptance after first confirmed login if this best-effort write is not possible.
        }
      }
      setSentEmail(values.email);
      setSent(true);
      notify.success("Sprawdź swoją skrzynkę email aby potwierdzić konto");
    } catch (error) {
      notify.error("Błąd rejestracji", error instanceof Error ? error.message : "Nie udało się zarejestrować.");
    }
  };

  if (sent) {
    return (
      <AuthCardLayout>
        <div className="text-center">
          <CardTitle className="text-3xl font-bold tracking-wide">Sprawdź email</CardTitle>
          <p className="mt-2 text-sm text-muted-foreground">
            Wysłaliśmy link potwierdzający na <strong>{sentEmail}</strong>
          </p>
        </div>
        <CardFooter className="justify-center px-0 pt-6">
          <Link to="/login" className="text-primary hover:underline text-sm">
            Wróć do logowania
          </Link>
        </CardFooter>
      </AuthCardLayout>
    );
  }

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
        <CardTitle className="text-3xl font-bold tracking-wide">Rejestracja</CardTitle>
        <p className="mt-1 text-sm text-muted-foreground">Utwórz nowe konto</p>
      </div>

      <CardContent className="px-0 pt-6">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleRegister)} noValidate className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="firstName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Imię</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="lastName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Nazwisko</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Email</FormLabel>
                  <FormControl>
                    <Input type="email" {...field} />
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
                    <PasswordInput placeholder="Min. 8 znaków" {...field} />
                  </FormControl>
                  <PasswordStrengthMeter password={passwordValue} />
                  <FormMessage />
                </FormItem>
              )}
            />
            {legalError && (
              <ReadError
                what="wymaganych dokumentów"
                retry={() => {
                  setLegalError(false);
                  setLegalLoading(true);
                  setAttempt((n) => n + 1);
                }}
              />
            )}
            {requiredDocuments.length > 0 && (
              <FormField
                control={form.control}
                name="acceptLegal"
                render={({ field }) => (
                  <FormItem>
                    <div className="flex items-start gap-3 rounded-md border p-3">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={(checked) => field.onChange(checked === true)}
                        />
                      </FormControl>
                      <div className="space-y-1 leading-none">
                        <FormLabel className="text-sm font-normal leading-5">
                          Akceptuję aktualne wersje dokumentów:{" "}
                          {requiredDocuments.map((doc, index) => (
                            <span key={doc.id}>
                              {index > 0 ? ", " : ""}
                              <Link
                                to={legalDocumentPath(doc.document_key)}
                                target="_blank"
                                className="text-primary underline underline-offset-4"
                              >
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
                )}
              />
            )}
            <FormField
              control={form.control}
              name="birthDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Data urodzenia</FormLabel>
                  <FormControl>
                    <Input type="date" {...field} />
                  </FormControl>
                  <p className="text-xs text-muted-foreground">
                    Data służy wyłącznie do sprawdzenia wieku. Nie zapisujemy jej.
                  </p>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="ageConfirmed"
              render={({ field }) => (
                <FormItem>
                  <div className="flex items-start gap-3 rounded-md border p-3">
                    <FormControl>
                      <Checkbox checked={field.value} onCheckedChange={(checked) => field.onChange(checked === true)} />
                    </FormControl>
                    <div className="space-y-1 leading-none">
                      <FormLabel className="text-sm font-normal leading-5">
                        Oświadczam, że mam ukończone 18 lat.
                      </FormLabel>
                      <FormMessage />
                    </div>
                  </div>
                </FormItem>
              )}
            />
            <PublicLegalLinks placement="auth" />
            <Button
              type="submit"
              className="w-full"
              disabled={form.formState.isSubmitting || legalLoading || legalError}
            >
              {(form.formState.isSubmitting || legalLoading) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Zarejestruj się
            </Button>
          </form>
        </Form>
      </CardContent>

      <CardFooter className="justify-center px-0 pb-0 pt-2 text-sm text-muted-foreground">
        <Link to="/login" className="text-primary hover:underline">
          Masz konto? Zaloguj się
        </Link>
      </CardFooter>
    </AuthCardLayout>
  );
}
