import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertTriangle, Loader2, Save, TestTube, ShieldAlert } from "lucide-react";
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form";
import { SettingsSection } from "@/features/shared/forms/SettingsSection";
import { SettingsHistoryList } from "@/features/shared/forms/SettingsHistoryList";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { notifyAdmins } from "@/features/shared/helpers/notifyAdmins";
import { notify, MSG } from "@/features/shared/helpers/messages";
import { PasswordInput } from "@/components/PasswordInput";
import { portSchema } from "@/features/shared/forms/schemas";
import { getMaskedSmtpSettings, MASKED_SECRET_VALUE } from "@/lib/securitySettingsApi";

const smtpSchema = z
  .object({
    host: z.string().optional().or(z.literal("")),
    port: portSchema,
    username: z.string().optional().or(z.literal("")),
    password_display: z.string().optional().or(z.literal("")),
    encryption_type: z.enum(["none", "ssl", "tls"]),
    sender_name: z.string().optional().or(z.literal("")),
    sender_email: z.string().optional().or(z.literal("")),
    is_active: z.boolean(),
  })
  .superRefine((val, ctx) => {
    if (val.is_active) {
      if (!val.host?.trim()) {
        ctx.addIssue({
          path: ["host"],
          code: z.ZodIssueCode.custom,
          message: "Host SMTP jest wymagany, gdy konfiguracja jest aktywna",
        });
      }
      if (!val.sender_email?.includes("@")) {
        ctx.addIssue({ path: ["sender_email"], code: z.ZodIssueCode.custom, message: "Podaj poprawny email nadawcy" });
      }
    }
  });

type SmtpForm = z.infer<typeof smtpSchema>;

export default function SmtpSettingsPage() {
  const [smtpId, setSmtpId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);

  const form = useForm<SmtpForm>({
    resolver: zodResolver(smtpSchema),
    defaultValues: {
      host: "",
      port: 587,
      username: "",
      password_display: "",
      encryption_type: "tls",
      sender_name: "",
      sender_email: "",
      is_active: false,
    },
  });

  const encryptionType = form.watch("encryption_type");

  useEffect(() => {
    const fetch = async () => {
      const data = await getMaskedSmtpSettings();
      if (data) {
        setSmtpId(data.id);
        form.reset({
          host: data.host || "",
          port: data.port || 587,
          username: data.username || "",
          password_display: data.password_display || "",
          encryption_type: (data.encryption_type as SmtpForm["encryption_type"]) || "tls",
          sender_name: data.sender_name || "",
          sender_email: data.sender_email || "",
          is_active: data.is_active,
        });
      }
      setLoading(false);
    };
    fetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Walidacja przechodzi → poproś o potwierdzenie zapisu.
  const requestSave = () => setConfirmSave(true);

  const executeSave = async () => {
    if (!smtpId) return;
    const values = form.getValues();
    setSaving(true);
    const { error } = await supabase.rpc("update_smtp_settings", {
      _id: smtpId,
      _host: values.host || "",
      _port: Number(values.port) || 587,
      _username: values.username || "",
      _password: values.password_display === MASKED_SECRET_VALUE ? "" : values.password_display || "",
      _encryption_type: values.encryption_type || "tls",
      _sender_name: values.sender_name || "",
      _sender_email: values.sender_email || "",
      _is_active: values.is_active,
    });
    setSaving(false);
    setConfirmSave(false);
    if (error) {
      notify.error("Nie udało się zapisać ustawień SMTP", error.message);
    } else {
      // Audit log tworzony automatycznie przez trigger audit_table_change na smtp_settings.
      notify.success(MSG.SAVED, "Konfiguracja SMTP zapisana");

      const {
        data: { user },
      } = await supabase.auth.getUser();
      notifyAdmins({
        title: "Zmiana konfiguracji SMTP",
        message: `Konfiguracja SMTP została zaktualizowana (host: ${values.host}, aktywna: ${values.is_active ? "tak" : "nie"}).`,
        type: "warning",
        link: "/admin/settings/smtp",
        excludeUserId: user?.id,
      });
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    const { data, error } = await supabase.functions.invoke("test-smtp");
    setTesting(false);

    if (error || data?.error) {
      notify.error("Test połączenia SMTP nie powiódł się", data?.error || error?.message);
      return;
    }
    if (data?.success) {
      notify.success(data.message || "Połączenie SMTP działa poprawnie");
      return;
    }
    notify.error(data?.message || "Połączenie SMTP nie działa");
  };

  if (loading) return <LoadingState title="Ładowanie ustawień SMTP" />;

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(requestSave)} noValidate className="space-y-6">
        <SettingsSection title="Konfiguracja SMTP" description="Ustawienia serwera do wysyłania emaili">
          <FormField
            control={form.control}
            name="is_active"
            render={({ field }) => (
              <FormItem className="flex items-center justify-between rounded-md border p-3 space-y-0">
                <div className="space-y-0.5">
                  <FormLabel>Status konfiguracji</FormLabel>
                  <p className="text-xs text-muted-foreground">Włącz, aby aktywować wysyłanie emaili</p>
                </div>
                <FormControl>
                  <Switch checked={field.value} onCheckedChange={field.onChange} />
                </FormControl>
              </FormItem>
            )}
          />

          <div className="grid grid-cols-2 gap-4">
            <FormField
              control={form.control}
              name="host"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Host</FormLabel>
                  <FormControl>
                    <Input placeholder="smtp.gmail.com" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="port"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Port</FormLabel>
                  <FormControl>
                    <Input type="number" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <FormField
              control={form.control}
              name="username"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Użytkownik</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="password_display"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Hasło</FormLabel>
                  <FormControl>
                    <PasswordInput
                      {...field}
                      onFocus={() => {
                        if (field.value === MASKED_SECRET_VALUE) field.onChange("");
                      }}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
          <FormField
            control={form.control}
            name="encryption_type"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Szyfrowanie</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger className="w-48">
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="none">Brak</SelectItem>
                    <SelectItem value="ssl">SSL</SelectItem>
                    <SelectItem value="tls">TLS</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />

          {encryptionType === "none" && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive dark:border-destructive/30">
              <div className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <p className="font-medium">
                  Brak szyfrowania — dane logowania SMTP będą przesyłane jawnym tekstem. Używaj tylko w środowisku
                  testowym.
                </p>
              </div>
            </div>
          )}
        </SettingsSection>

        <SettingsSection title="Nadawca" description="Dane wyświetlane jako nadawca emaili">
          <div className="grid grid-cols-2 gap-4">
            <FormField
              control={form.control}
              name="sender_name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nazwa nadawcy</FormLabel>
                  <FormControl>
                    <Input placeholder="Moja Aplikacja" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="sender_email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Email nadawcy</FormLabel>
                  <FormControl>
                    <Input type="email" placeholder="noreply@example.com" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </SettingsSection>

        <div className="rounded-lg border border-amber-300/40 bg-amber-50/40 p-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
            <div>
              <p className="font-medium">Zmiana SMTP wpływa na cały system</p>
              <p className="text-xs mt-0.5 opacity-80">
                Reset hasła, zaproszenia i wszystkie e‑maile systemowe będą wysyłane przez tę konfigurację. Wykonaj test
                połączenia po każdym zapisie.
              </p>
            </div>
          </div>
        </div>

        <div className="flex gap-2">
          <Button type="submit" disabled={saving}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            Zapisz SMTP
          </Button>
          <Button type="button" variant="outline" onClick={handleTestConnection} disabled={testing || saving}>
            {testing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <TestTube className="mr-2 h-4 w-4" />} Test
            połączenia
          </Button>
        </div>

        <SettingsHistoryList
          domain="smtp_settings"
          title="Historia zmian SMTP"
          description="Ostatnie modyfikacje konfiguracji serwera SMTP."
        />

        <ConfirmDialog
          open={confirmSave}
          onOpenChange={setConfirmSave}
          title="Zapisać konfigurację SMTP?"
          description="Zmiana konfiguracji SMTP wpłynie na wysyłanie wszystkich emaili systemowych: reset hasła, zaproszenia, powiadomienia. Błędna konfiguracja może uniemożliwić wysyłanie emaili."
          confirmLabel="Zapisz SMTP"
          confirmVariant="default"
          loading={saving}
          onConfirm={executeSave}
        />
      </form>
    </Form>
  );
}
