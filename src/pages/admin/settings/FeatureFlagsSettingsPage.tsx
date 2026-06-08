import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Checkbox } from '@/components/ui/checkbox';
import { Slider } from '@/components/ui/slider';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Plus, Trash2, Pencil, ToggleLeft } from 'lucide-react';
import { Form, FormField, FormItem, FormLabel, FormControl, FormDescription, FormMessage } from '@/components/ui/form';
import { ConfirmDialog } from '@/features/shared/ui/ConfirmDialog';
import { StatusBadge } from '@/features/shared/ui/StatusBadge';
import { DataTable } from '@/features/shared/table/DataTable';
import { FormActions } from '@/features/shared/forms/FormActions';
import { requiredString } from '@/features/shared/forms/schemas';
import { notify, MSG, LABELS } from '@/features/shared/helpers/messages';

type AppRole = 'super_admin' | 'admin' | 'user';

type FeatureFlagRow = {
  id: string;
  key: string;
  name: string;
  description: string;
  is_enabled: boolean;
  rollout_percent: number;
  target_roles: AppRole[];
  target_group_ids: string[];
  updated_at: string;
};

type GroupOption = { id: string; name: string };

const ROLE_OPTIONS: { value: AppRole; label: string }[] = [
  { value: 'super_admin', label: 'Super admin' },
  { value: 'admin', label: 'Administrator' },
  { value: 'user', label: 'Użytkownik' },
];

const flagSchema = z.object({
  key: requiredString('Klucz').regex(/^[a-z0-9_.-]+$/, 'Dozwolone: małe litery, cyfry, . _ -'),
  name: requiredString('Nazwa'),
  description: z.string().optional().or(z.literal('')),
  is_enabled: z.boolean(),
  rollout_percent: z.number().int().min(0).max(100),
  target_roles: z.array(z.enum(['super_admin', 'admin', 'user'])),
  target_group_ids: z.array(z.string()),
});

type FlagForm = z.infer<typeof flagSchema>;

const EMPTY_FORM: FlagForm = {
  key: '',
  name: '',
  description: '',
  is_enabled: false,
  rollout_percent: 100,
  target_roles: [],
  target_group_ids: [],
};

export default function FeatureFlagsSettingsPage() {
  const [flags, setFlags] = useState<FeatureFlagRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const form = useForm<FlagForm>({
    resolver: zodResolver(flagSchema),
    defaultValues: EMPTY_FORM,
  });

  const { data: groups = [] } = useQuery<GroupOption[]>({
    queryKey: ['groups', 'options'],
    queryFn: async () => {
      const { data, error } = await supabase.from('groups').select('id, name').order('name');
      if (error) throw error;
      return (data ?? []) as GroupOption[];
    },
    staleTime: 5 * 60 * 1000,
  });

  const fetchFlags = useCallback(async () => {
    setLoading(true);
    const { data } = (await supabase
      .from('feature_flags' as never)
      .select('id, key, name, description, is_enabled, rollout_percent, target_roles, target_group_ids, updated_at')
      .order('key', { ascending: true })) as unknown as { data: FeatureFlagRow[] | null };
    setFlags(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void fetchFlags();
  }, [fetchFlags]);

  const openCreate = () => {
    setEditId(null);
    form.reset(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (flag: FeatureFlagRow) => {
    setEditId(flag.id);
    form.reset({
      key: flag.key,
      name: flag.name,
      description: flag.description ?? '',
      is_enabled: flag.is_enabled,
      rollout_percent: flag.rollout_percent,
      target_roles: flag.target_roles ?? [],
      target_group_ids: flag.target_group_ids ?? [],
    });
    setDialogOpen(true);
  };

  const handleSave = async (values: FlagForm) => {
    const payload = {
      key: values.key,
      name: values.name,
      description: values.description ?? '',
      is_enabled: values.is_enabled,
      rollout_percent: values.rollout_percent,
      target_roles: values.target_roles,
      target_group_ids: values.target_group_ids,
    };

    try {
      if (editId) {
        const { error } = await supabase
          .from('feature_flags' as never)
          .update(payload as never)
          .eq('id', editId);
        if (error) throw error;
        notify.success(MSG.SAVED, 'Flaga zaktualizowana');
      } else {
        const { error } = await supabase.from('feature_flags' as never).insert(payload as never);
        if (error) throw error;
        notify.success(MSG.CREATED, 'Flaga utworzona');
      }
    } catch (error) {
      notify.error(MSG.SAVE_ERROR, error instanceof Error ? error.message : 'Nieznany błąd');
      return;
    }

    setDialogOpen(false);
    void fetchFlags();
  };

  const handleToggle = async (flag: FeatureFlagRow, next: boolean) => {
    try {
      const { error } = await supabase
        .from('feature_flags' as never)
        .update({ is_enabled: next } as never)
        .eq('id', flag.id);
      if (error) throw error;
      void fetchFlags();
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : 'Nieznany błąd');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const { error } = await supabase.from('feature_flags' as never).delete().eq('id', id);
      if (error) throw error;
      notify.success(MSG.DELETED, 'Flaga usunięta');
      void fetchFlags();
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : 'Nieznany błąd');
    }
  };

  const groupName = (id: string) => groups.find((g) => g.id === id)?.name ?? id;
  const deleteFlagName = flags.find((f) => f.id === confirmDeleteId)?.name;

  const targetingSummary = (flag: FeatureFlagRow) => {
    const hasTargeting = (flag.target_roles?.length ?? 0) > 0 || (flag.target_group_ids?.length ?? 0) > 0;
    if (!hasTargeting) return `Rollout ${flag.rollout_percent}%`;
    const parts: string[] = [];
    if (flag.target_roles?.length) parts.push(`${flag.target_roles.length} rola/role`);
    if (flag.target_group_ids?.length) parts.push(`${flag.target_group_ids.length} grupa/grupy`);
    return parts.join(', ');
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2"><ToggleLeft className="h-5 w-5" /> Flagi funkcji</CardTitle>
            <CardDescription>Stopniowe udostępnianie funkcji: rollout procentowy lub targetowanie po rolach/grupach.</CardDescription>
          </div>
          <Button onClick={openCreate} size="sm"><Plus className="mr-2 h-4 w-4" /> Dodaj flagę</Button>
        </CardHeader>
        <CardContent>
          <DataTable
            rows={flags}
            loading={loading}
            searchPlaceholder="Szukaj flag..."
            searchableText={(f) => `${f.key} ${f.name}`}
            emptyTitle="Brak flag funkcji"
            emptyDescription="Dodaj pierwszą flagę, aby stopniowo udostępniać funkcje wybranym użytkownikom."
            columns={[
              { id: 'name', header: 'Nazwa', sortable: true, accessor: (f) => f.name, className: 'font-medium', cell: (f) => f.name },
              { id: 'key', header: 'Klucz', className: 'text-xs text-muted-foreground', cell: (f) => <code className="text-xs">{f.key}</code> },
              { id: 'targeting', header: 'Zasięg', cell: (f) => <span className="text-sm text-muted-foreground">{targetingSummary(f)}</span> },
              {
                id: 'enabled', header: 'Aktywna',
                cell: (f) => (
                  <div className="flex items-center gap-2">
                    <StatusBadge variant="webhook" status={f.is_enabled ? 'active' : 'inactive'} />
                    <Switch checked={f.is_enabled} onCheckedChange={(v) => handleToggle(f, v)} />
                  </div>
                ),
              },
            ]}
            rowActions={(f) => (
              <div className="flex justify-end gap-1">
                <Button variant="ghost" size="icon" onClick={() => openEdit(f)} title="Edytuj"><Pencil className="h-4 w-4" /></Button>
                <Button variant="ghost" size="icon" onClick={() => setConfirmDeleteId(f.id)} title="Usuń"><Trash2 className="h-4 w-4 text-destructive" /></Button>
              </div>
            )}
          />
        </CardContent>
      </Card>

      <ConfirmDialog
        open={!!confirmDeleteId}
        onOpenChange={(open) => { if (!open) setConfirmDeleteId(null); }}
        title="Usunąć flagę funkcji?"
        description={`Flaga "${deleteFlagName}" zostanie trwale usunięta. Kod sprawdzający tę flagę zacznie otrzymywać wartość wyłączoną. Tej operacji nie można cofnąć.`}
        confirmLabel="Usuń flagę"
        onConfirm={async () => {
          if (confirmDeleteId) await handleDelete(confirmDeleteId);
          setConfirmDeleteId(null);
        }}
      />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editId ? 'Edytuj flagę' : 'Nowa flaga'}</DialogTitle>
            <DialogDescription>Ustaw zasięg: rollout procentowy (gdy brak targetowania) lub konkretne role/grupy.</DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(handleSave)} noValidate className="space-y-4">
              <FormField control={form.control} name="key" render={({ field }) => (
                <FormItem>
                  <FormLabel>Klucz</FormLabel>
                  <FormControl><Input placeholder="np. new_checkout" {...field} disabled={!!editId} /></FormControl>
                  <FormDescription>Identyfikator używany w kodzie (useFeatureFlag). Niezmienny po utworzeniu.</FormDescription>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="name" render={({ field }) => (
                <FormItem><FormLabel>Nazwa</FormLabel><FormControl><Input placeholder="np. Nowy checkout" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="description" render={({ field }) => (
                <FormItem><FormLabel>Opis (opcjonalny)</FormLabel><FormControl><Textarea rows={2} placeholder="Do czego służy ta flaga" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="is_enabled" render={({ field }) => (
                <FormItem className="flex items-center gap-2 space-y-0">
                  <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} id="ff-enabled" /></FormControl>
                  <FormLabel htmlFor="ff-enabled" className="!mt-0">Aktywna</FormLabel>
                </FormItem>
              )} />
              <Separator />
              <FormField control={form.control} name="rollout_percent" render={({ field }) => (
                <FormItem>
                  <FormLabel>Rollout: {field.value}%</FormLabel>
                  <FormControl>
                    <Slider min={0} max={100} step={5} value={[field.value]} onValueChange={(v) => field.onChange(v[0])} />
                  </FormControl>
                  <FormDescription>Procent użytkowników (deterministyczny hash). Ignorowany, gdy ustawisz role lub grupy poniżej.</FormDescription>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="target_roles" render={({ field }) => (
                <FormItem>
                  <FormLabel>Targetowanie po rolach</FormLabel>
                  <div className="grid grid-cols-1 gap-2">
                    {ROLE_OPTIONS.map((role) => (
                      <label key={role.value} className="flex items-center gap-2 cursor-pointer text-sm">
                        <Checkbox
                          checked={field.value.includes(role.value)}
                          onCheckedChange={() => field.onChange(
                            field.value.includes(role.value)
                              ? field.value.filter((r) => r !== role.value)
                              : [...field.value, role.value],
                          )}
                        />
                        <span>{role.label}</span>
                      </label>
                    ))}
                  </div>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="target_group_ids" render={({ field }) => (
                <FormItem>
                  <FormLabel>Targetowanie po grupach</FormLabel>
                  {groups.length === 0 ? (
                    <p className="text-sm text-muted-foreground py-2">Brak grup do wyboru.</p>
                  ) : (
                    <div className="grid grid-cols-1 gap-2 max-h-[160px] overflow-y-auto">
                      {groups.map((g) => (
                        <label key={g.id} className="flex items-center gap-2 cursor-pointer text-sm">
                          <Checkbox
                            checked={field.value.includes(g.id)}
                            onCheckedChange={() => field.onChange(
                              field.value.includes(g.id)
                                ? field.value.filter((id) => id !== g.id)
                                : [...field.value, g.id],
                            )}
                          />
                          <span>{groupName(g.id)}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  <FormDescription>Gdy wybierzesz role lub grupy, flaga działa tylko dla nich (rollout ignorowany).</FormDescription>
                  <FormMessage />
                </FormItem>
              )} />
              <FormActions
                onCancel={() => setDialogOpen(false)}
                loading={form.formState.isSubmitting}
                submitLabel={editId ? LABELS.save : LABELS.create}
              />
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
