import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Save } from "lucide-react";
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form";
import { SettingsSection } from "@/features/shared/forms/SettingsSection";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { SettingsHistoryList } from "@/features/shared/forms/SettingsHistoryList";
import { notify, MSG } from "@/features/shared/helpers/messages";

const regSchema = z.object({
  allow_self_signup: z.boolean(),
  allow_admin_creation: z.boolean(),
  allow_email_invitation: z.boolean(),
  default_role: z.enum(["user", "admin", "super_admin"]),
  require_email_verification: z.boolean(),
});
type RegForm = z.infer<typeof regSchema>;

const TOGGLES: { name: keyof RegForm; title: string; hint: string }[] = [
  { name: "allow_self_signup", title: "Samodzielna rejestracja", hint: "Użytkownicy mogą sami tworzyć konta" },
  { name: "allow_admin_creation", title: "Tworzenie przez admina", hint: "Admin może tworzyć konta użytkowników" },
  { name: "allow_email_invitation", title: "Zaproszenia email", hint: "Wysyłanie zaproszeń na email" },
  { name: "require_email_verification", title: "Weryfikacja email", hint: "Wymagaj potwierdzenia adresu email" },
];

export default function RegistrationSettingsPage() {
  const [settingsId, setSettingsId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const form = useForm<RegForm>({
    resolver: zodResolver(regSchema),
    defaultValues: {
      allow_self_signup: false,
      allow_admin_creation: true,
      allow_email_invitation: true,
      default_role: "user",
      require_email_verification: true,
    },
  });

  useEffect(() => {
    const fetch = async () => {
      const { data } = await supabase.from("registration_settings").select("*").limit(1).single();
      if (data) {
        setSettingsId(data.id);
        form.reset({
          allow_self_signup: data.allow_self_signup,
          allow_admin_creation: data.allow_admin_creation,
          allow_email_invitation: data.allow_email_invitation,
          default_role: (data.default_role as RegForm["default_role"]) || "user",
          require_email_verification: data.require_email_verification,
        });
      }
      setLoading(false);
    };
    fetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSave = async (values: RegForm) => {
    if (!settingsId) return;
    const { error } = await supabase
      .from("registration_settings")
      .update({
        allow_self_signup: values.allow_self_signup,
        allow_admin_creation: values.allow_admin_creation,
        allow_email_invitation: values.allow_email_invitation,
        default_role: values.default_role,
        require_email_verification: values.require_email_verification,
      })
      .eq("id", settingsId);
    if (error) notify.error(MSG.SAVE_ERROR, error.message);
    else notify.success(MSG.SAVED);
  };

  if (loading) return <LoadingState title="Ładowanie ustawień rejestracji" />;

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(handleSave)} noValidate className="space-y-6">
        <SettingsSection title="Metody rejestracji" description="Konfiguruj dostępne sposoby tworzenia kont">
          {TOGGLES.map((t) => (
            <FormField
              key={t.name}
              control={form.control}
              name={t.name}
              render={({ field }) => (
                <FormItem className="flex items-center justify-between rounded-md border p-3 space-y-0">
                  <div className="space-y-0.5">
                    <FormLabel>{t.title}</FormLabel>
                    <p className="text-xs text-muted-foreground">{t.hint}</p>
                  </div>
                  <FormControl>
                    <Switch checked={field.value as boolean} onCheckedChange={field.onChange} />
                  </FormControl>
                </FormItem>
              )}
            />
          ))}
        </SettingsSection>

        <SettingsSection title="Domyślna rola" description="Rola przypisywana nowym użytkownikom">
          <FormField
            control={form.control}
            name="default_role"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Rola</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger className="w-48">
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="user">User</SelectItem>
                    <SelectItem value="admin">Admin</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        </SettingsSection>

        <Button type="submit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Save className="mr-2 h-4 w-4" />
          )}
          Zapisz ustawienia
        </Button>

        <SettingsHistoryList
          domain="registration_settings"
          title="Historia zmian ustawień rejestracji"
          description="Ostatnie modyfikacje konfiguracji rejestracji nowych użytkowników."
        />
      </form>
    </Form>
  );
}
