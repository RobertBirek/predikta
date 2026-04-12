import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { Loader2, Pencil } from 'lucide-react';
import { SettingsSection } from '@/features/shared/forms/SettingsSection';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { EmptyState } from '@/features/shared/ui/states/EmptyState';

type EmailTemplate = {
  id: string;
  code: string;
  name: string;
  subject: string;
  html_body: string;
  plain_text_body: string;
  is_active: boolean;
};

export default function EmailTemplatesPage() {
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [editOpen, setEditOpen] = useState(false);
  const [editTemplate, setEditTemplate] = useState<EmailTemplate | null>(null);
  const [saving, setSaving] = useState(false);

  const fetchTemplates = async () => {
    const { data } = await supabase.from('email_templates').select('*').order('code');
    if (data) setTemplates(data as unknown as EmailTemplate[]);
    setLoading(false);
  };

  useEffect(() => { fetchTemplates(); }, []);

  const handleSave = async () => {
    if (!editTemplate) return;
    setSaving(true);
    const { error } = await supabase.from('email_templates').update({
      name: editTemplate.name,
      subject: editTemplate.subject,
      html_body: editTemplate.html_body,
      plain_text_body: editTemplate.plain_text_body,
      is_active: editTemplate.is_active,
    }).eq('id', editTemplate.id);
    setSaving(false);
    if (error) toast.error(error.message);
    else { toast.success('Szablon zapisany'); setEditOpen(false); fetchTemplates(); }
  };

  const toggleActive = async (t: EmailTemplate) => {
    const { error } = await supabase.from('email_templates').update({ is_active: !t.is_active }).eq('id', t.id);
    if (error) toast.error(error.message);
    else fetchTemplates();
  };

  if (loading) return <LoadingState title="Ładowanie szablonów email" />;

  return (
    <div className="space-y-6">
      <SettingsSection title="Szablony email" description="Szablony systemowych wiadomości email">
        {templates.length === 0 ? (
          <EmptyState title="Brak szablonów" description="Nie skonfigurowano jeszcze żadnych szablonów email." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Kod</TableHead>
                <TableHead>Nazwa</TableHead>
                <TableHead>Temat</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-12"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {templates.map((t) => (
                <TableRow key={t.id}>
                  <TableCell><Badge variant="secondary">{t.code}</Badge></TableCell>
                  <TableCell className="font-medium">{t.name}</TableCell>
                  <TableCell className="text-muted-foreground text-sm">{t.subject}</TableCell>
                  <TableCell>
                    <Switch checked={t.is_active} onCheckedChange={() => toggleActive(t)} />
                  </TableCell>
                  <TableCell>
                    <Button variant="ghost" size="icon" onClick={() => { setEditTemplate({ ...t }); setEditOpen(true); }}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </SettingsSection>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edytuj szablon: {editTemplate?.code}</DialogTitle>
            <DialogDescription>Modyfikuj treść szablonu email</DialogDescription>
          </DialogHeader>
          {editTemplate && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2"><Label>Nazwa</Label><Input value={editTemplate.name} onChange={(e) => setEditTemplate(t => t ? { ...t, name: e.target.value } : t)} /></div>
                <div className="space-y-2"><Label>Temat</Label><Input value={editTemplate.subject} onChange={(e) => setEditTemplate(t => t ? { ...t, subject: e.target.value } : t)} /></div>
              </div>
              <div className="space-y-2">
                <Label>Treść HTML</Label>
                <Textarea rows={8} value={editTemplate.html_body} onChange={(e) => setEditTemplate(t => t ? { ...t, html_body: e.target.value } : t)} className="font-mono text-xs" />
              </div>
              <div className="space-y-2">
                <Label>Treść tekstowa</Label>
                <Textarea rows={4} value={editTemplate.plain_text_body} onChange={(e) => setEditTemplate(t => t ? { ...t, plain_text_body: e.target.value } : t)} className="font-mono text-xs" />
              </div>
              <div className="flex items-center gap-2">
                <Switch checked={editTemplate.is_active} onCheckedChange={(v) => setEditTemplate(t => t ? { ...t, is_active: v } : t)} />
                <Label>Aktywny</Label>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)}>Anuluj</Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Zapisz
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
