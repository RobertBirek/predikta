import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Pencil } from 'lucide-react';
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from '@/components/ui/form';
import { SettingsSection } from '@/features/shared/forms/SettingsSection';
import { FormActions } from '@/features/shared/forms/FormActions';
import { requiredString, optionalString } from '@/features/shared/forms/schemas';
import { DataTable } from '@/features/shared/table/DataTable';
import { notify, MSG } from '@/features/shared/helpers/messages';

type EmailTemplate = {
  id: string;
  code: string;
  slug: string;
  name: string;
  subject: string;
  html_body: string;
  plain_text_body: string;
  is_active: boolean;
};

const templateSchema = z.object({
  name: requiredString('Nazwa'),
  subject: requiredString('Temat'),
  html_body: optionalString,
  plain_text_body: optionalString,
  is_active: z.boolean(),
});

type TemplateForm = z.infer<typeof templateSchema>;

export default function EmailTemplatesPage() {
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [editOpen, setEditOpen] = useState(false);
  const [editTemplate, setEditTemplate] = useState<EmailTemplate | null>(null);

  const form = useForm<TemplateForm>({
    resolver: zodResolver(templateSchema),
    defaultValues: { name: '', subject: '', html_body: '', plain_text_body: '', is_active: true },
  });

  const fetchTemplates = async () => {
    const { data } = await supabase.from('email_templates').select('*').order('code');
    if (data) setTemplates(data as unknown as EmailTemplate[]);
    setLoading(false);
  };

  useEffect(() => { fetchTemplates(); }, []);

  const openEdit = (t: EmailTemplate) => {
    setEditTemplate(t);
    form.reset({
      name: t.name,
      subject: t.subject,
      html_body: t.html_body ?? '',
      plain_text_body: t.plain_text_body ?? '',
      is_active: t.is_active,
    });
    setEditOpen(true);
  };

  const handleSave = async (values: TemplateForm) => {
    if (!editTemplate) return;
    const { error } = await supabase.from('email_templates').update({
      name: values.name,
      subject: values.subject,
      html_body: values.html_body,
      plain_text_body: values.plain_text_body,
      is_active: values.is_active,
    } as never).eq('id', editTemplate.id);
    if (error) notify.error(MSG.SAVE_ERROR, error.message);
    else { notify.success(MSG.SAVED); setEditOpen(false); fetchTemplates(); }
  };

  const toggleActive = async (t: EmailTemplate) => {
    const { error } = await supabase.from('email_templates').update({ is_active: !t.is_active } as never).eq('id', t.id);
    if (error) notify.error(MSG.ACTION_ERROR, error.message);
    else fetchTemplates();
  };

  return (
    <div className="space-y-6">
      <SettingsSection title="Szablony email" description="Szablony systemowych wiadomości email">
        <DataTable
          rows={templates}
          loading={loading}
          searchPlaceholder="Szukaj szablonu..."
          searchableText={(t) => `${t.code} ${t.slug} ${t.name} ${t.subject}`}
          emptyTitle="Brak szablonów"
          emptyDescription="Nie skonfigurowano jeszcze żadnych szablonów email."
          columns={[
            { id: 'code', header: 'Kod', sortable: true, accessor: (t) => t.code, cell: (t) => <Badge variant="secondary">{t.code}</Badge> },
            { id: 'slug', header: 'Slug', sortable: true, accessor: (t) => t.slug, cell: (t) => <Badge variant="outline">{t.slug}</Badge> },
            { id: 'name', header: 'Nazwa', sortable: true, accessor: (t) => t.name, className: 'font-medium', cell: (t) => t.name },
            { id: 'subject', header: 'Temat', className: 'text-muted-foreground text-sm', cell: (t) => t.subject },
            { id: 'status', header: 'Status', cell: (t) => <Switch checked={t.is_active} onCheckedChange={() => toggleActive(t)} /> },
          ]}
          rowActions={(t) => (
            <Button variant="ghost" size="icon" onClick={() => openEdit(t)} aria-label="Edytuj szablon">
              <Pencil className="h-4 w-4" />
            </Button>
          )}
        />
      </SettingsSection>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edytuj szablon: {editTemplate?.code}</DialogTitle>
            <DialogDescription>Modyfikuj treść szablonu email</DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(handleSave)} noValidate className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <FormField control={form.control} name="name" render={({ field }) => (
                  <FormItem><FormLabel>Nazwa</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                )} />
                <FormField control={form.control} name="subject" render={({ field }) => (
                  <FormItem><FormLabel>Temat</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                )} />
              </div>
              <FormField control={form.control} name="html_body" render={({ field }) => (
                <FormItem><FormLabel>Treść HTML</FormLabel><FormControl><Textarea rows={8} className="font-mono text-xs" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="plain_text_body" render={({ field }) => (
                <FormItem><FormLabel>Treść tekstowa</FormLabel><FormControl><Textarea rows={4} className="font-mono text-xs" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="is_active" render={({ field }) => (
                <FormItem className="flex items-center gap-2 space-y-0">
                  <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                  <FormLabel className="!mt-0">Aktywny</FormLabel>
                </FormItem>
              )} />
              <FormActions onCancel={() => setEditOpen(false)} loading={form.formState.isSubmitting} />
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
