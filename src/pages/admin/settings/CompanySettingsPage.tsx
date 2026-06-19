import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, Save } from 'lucide-react';
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from '@/components/ui/form';
import { SettingsSection } from '@/features/shared/forms/SettingsSection';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { notify, MSG } from '@/features/shared/helpers/messages';

const COMPANY_KEYS = [
  'company_name', 'company_legal_name', 'company_address', 'company_city', 'company_postal_code',
  'company_country', 'company_tax_id', 'company_bank_name', 'company_bank_account',
  'company_email', 'company_phone', 'company_website',
] as const;

const optionalText = z.string().optional().or(z.literal(''));
const optionalEmail = z.string().email('Nieprawidłowy adres e-mail').optional().or(z.literal(''));

const companySchema = z.object({
  company_name: optionalText,
  company_legal_name: optionalText,
  company_address: optionalText,
  company_city: optionalText,
  company_postal_code: optionalText,
  company_country: optionalText,
  company_tax_id: optionalText,
  company_bank_name: optionalText,
  company_bank_account: optionalText,
  company_email: optionalEmail,
  company_phone: optionalText,
  company_website: optionalText,
});
type CompanyForm = z.infer<typeof companySchema>;

const EMPTY: CompanyForm = Object.fromEntries(COMPANY_KEYS.map((k) => [k, ''])) as CompanyForm;

export default function CompanySettingsPage() {
  const [loading, setLoading] = useState(true);

  const form = useForm<CompanyForm>({ resolver: zodResolver(companySchema), defaultValues: EMPTY });

  useEffect(() => {
    const fetch = async () => {
      const { data } = await supabase.from('app_settings').select('*').in('key', COMPANY_KEYS as unknown as string[]);
      const map: CompanyForm = { ...EMPTY };
      data?.forEach((s) => { (map as Record<string, string>)[s.key] = typeof s.value === 'string' ? s.value : JSON.stringify(s.value); });
      form.reset(map);
      setLoading(false);
    };
    fetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSave = async (values: CompanyForm) => {
    try {
      for (const [key, value] of Object.entries(values)) {
        await supabase.from('app_settings').upsert({ key, value: JSON.stringify(value ?? ''), description: `Ustawienie firmy: ${key}` }, { onConflict: 'key' });
      }
      notify.success(MSG.SAVED);
    } catch (e: unknown) { notify.error(MSG.SAVE_ERROR, e instanceof Error ? e.message : String(e)); }
  };

  if (loading) return <LoadingState title="Ładowanie danych firmy" />;

  const text = (name: keyof CompanyForm, label: string, type = 'text') => (
    <FormField control={form.control} name={name} render={({ field }) => (
      <FormItem><FormLabel>{label}</FormLabel><FormControl><Input type={type} {...field} /></FormControl><FormMessage /></FormItem>
    )} />
  );

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(handleSave)} noValidate className="space-y-6">
        <SettingsSection title="Dane firmy" description="Dane prawne i handlowe">
          <div className="grid grid-cols-2 gap-4">
            {text('company_name', 'Nazwa firmy')}
            {text('company_legal_name', 'Nazwa prawna')}
          </div>
          {text('company_tax_id', 'NIP')}
        </SettingsSection>

        <SettingsSection title="Adres">
          {text('company_address', 'Adres')}
          <div className="grid grid-cols-3 gap-4">
            {text('company_city', 'Miasto')}
            {text('company_postal_code', 'Kod pocztowy')}
            {text('company_country', 'Kraj')}
          </div>
        </SettingsSection>

        <SettingsSection title="Dane kontaktowe">
          <div className="grid grid-cols-2 gap-4">
            {text('company_email', 'Email', 'email')}
            {text('company_phone', 'Telefon')}
          </div>
          {text('company_website', 'Strona www')}
        </SettingsSection>

        <SettingsSection title="Dane bankowe">
          <div className="grid grid-cols-2 gap-4">
            {text('company_bank_name', 'Nazwa banku')}
            {text('company_bank_account', 'Numer konta')}
          </div>
        </SettingsSection>

        <Button type="submit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          Zapisz ustawienia
        </Button>
      </form>
    </Form>
  );
}
