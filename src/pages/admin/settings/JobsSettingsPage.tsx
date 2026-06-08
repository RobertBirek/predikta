import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Form, FormField, FormItem, FormLabel, FormControl, FormDescription, FormMessage } from '@/components/ui/form';
import { Plus, Trash2, Pencil, Clock, History } from 'lucide-react';
import { ConfirmDialog } from '@/features/shared/ui/ConfirmDialog';
import { StatusBadge } from '@/features/shared/ui/StatusBadge';
import { DataTable } from '@/features/shared/table/DataTable';
import { FormActions } from '@/features/shared/forms/FormActions';
import { requiredString } from '@/features/shared/forms/schemas';
import { useHasPermission } from '@/hooks/useHasPermission';
import { notify, MSG, LABELS } from '@/features/shared/helpers/messages';

type ScheduledJobRow = {
  id: string;
  key: string;
  name: string;
  description: string;
  schedule: string;
  command: string;
  is_enabled: boolean;
  updated_at: string;
};

type JobRun = {
  runid: number;
  status: string;
  return_message: string | null;
  start_time: string | null;
  end_time: string | null;
};

const jobSchema = z.object({
  key: requiredString('Klucz').regex(/^[a-z0-9_.-]+$/, 'Dozwolone: małe litery, cyfry, . _ -'),
  name: requiredString('Nazwa'),
  description: z.string().optional().or(z.literal('')),
  schedule: requiredString('Harmonogram'),
  command: requiredString('Polecenie'),
});

type JobForm = z.infer<typeof jobSchema>;

const EMPTY_FORM: JobForm = { key: '', name: '', description: '', schedule: '', command: '' };

function formatTime(value: string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleString('pl-PL');
}

export default function JobsSettingsPage() {
  const { allowed: canManage } = useHasPermission('jobs.manage');

  const [jobs, setJobs] = useState<ScheduledJobRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [historyJob, setHistoryJob] = useState<ScheduledJobRow | null>(null);
  const [runs, setRuns] = useState<JobRun[]>([]);
  const [runsLoading, setRunsLoading] = useState(false);

  const form = useForm<JobForm>({ resolver: zodResolver(jobSchema), defaultValues: EMPTY_FORM });

  const fetchJobs = useCallback(async () => {
    setLoading(true);
    const { data } = (await supabase
      .from('scheduled_jobs' as never)
      .select('id, key, name, description, schedule, command, is_enabled, updated_at')
      .order('key', { ascending: true })) as unknown as { data: ScheduledJobRow[] | null };
    setJobs(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void fetchJobs();
  }, [fetchJobs]);

  const openCreate = () => {
    setEditId(null);
    form.reset(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (job: ScheduledJobRow) => {
    setEditId(job.id);
    form.reset({
      key: job.key,
      name: job.name,
      description: job.description ?? '',
      schedule: job.schedule,
      command: job.command,
    });
    setDialogOpen(true);
  };

  const handleSave = async (values: JobForm) => {
    try {
      const { error } = await supabase.rpc('cron_schedule_job' as never, {
        _key: values.key,
        _name: values.name,
        _description: values.description ?? '',
        _schedule: values.schedule,
        _command: values.command,
      } as never);
      if (error) throw error;
      notify.success(editId ? MSG.SAVED : MSG.CREATED, `Zadanie "${values.name}" zaplanowane`);
    } catch (error) {
      notify.error(MSG.SAVE_ERROR, error instanceof Error ? error.message : 'Nieznany błąd');
      return;
    }
    setDialogOpen(false);
    void fetchJobs();
  };

  const handleToggle = async (job: ScheduledJobRow, next: boolean) => {
    try {
      const { error } = await supabase.rpc('cron_set_job_enabled' as never, { _id: job.id, _enabled: next } as never);
      if (error) throw error;
      void fetchJobs();
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : 'Nieznany błąd');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const { error } = await supabase.rpc('cron_delete_job' as never, { _id: id } as never);
      if (error) throw error;
      notify.success(MSG.DELETED, 'Zadanie usunięte');
      void fetchJobs();
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : 'Nieznany błąd');
    }
  };

  const openHistory = async (job: ScheduledJobRow) => {
    setHistoryJob(job);
    setRuns([]);
    setRunsLoading(true);
    const { data } = (await supabase.rpc('list_job_runs' as never, { _id: job.id, _limit: 20 } as never)) as unknown as {
      data: JobRun[] | null;
    };
    setRuns(data ?? []);
    setRunsLoading(false);
  };

  const deleteJobName = jobs.find((j) => j.id === confirmDeleteId)?.name;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2"><Clock className="h-5 w-5" /> Cron / Zadania</CardTitle>
            <CardDescription>Zadania cykliczne pg_cron — harmonogram w składni cron, historia uruchomień.</CardDescription>
          </div>
          {canManage && (
            <Button onClick={openCreate} size="sm"><Plus className="mr-2 h-4 w-4" /> Dodaj zadanie</Button>
          )}
        </CardHeader>
        <CardContent>
          <DataTable
            rows={jobs}
            loading={loading}
            searchPlaceholder="Szukaj zadań..."
            searchableText={(j) => `${j.key} ${j.name}`}
            emptyTitle="Brak zaplanowanych zadań"
            emptyDescription={canManage ? 'Dodaj pierwsze zadanie cron, aby uruchamiać polecenia cyklicznie.' : 'Brak zadań do wyświetlenia.'}
            columns={[
              { id: 'name', header: 'Nazwa', sortable: true, accessor: (j) => j.name, className: 'font-medium', cell: (j) => j.name },
              { id: 'key', header: 'Klucz', className: 'text-xs text-muted-foreground', cell: (j) => <code className="text-xs">{j.key}</code> },
              { id: 'schedule', header: 'Harmonogram', cell: (j) => <code className="text-xs">{j.schedule}</code> },
              {
                id: 'enabled', header: 'Aktywne',
                cell: (j) => (
                  <div className="flex items-center gap-2">
                    <StatusBadge variant="webhook" status={j.is_enabled ? 'active' : 'inactive'} />
                    {canManage && <Switch checked={j.is_enabled} onCheckedChange={(v) => handleToggle(j, v)} />}
                  </div>
                ),
              },
            ]}
            rowActions={(j) => (
              <div className="flex justify-end gap-1">
                <Button variant="ghost" size="icon" onClick={() => void openHistory(j)} title="Historia uruchomień"><History className="h-4 w-4" /></Button>
                {canManage && (
                  <>
                    <Button variant="ghost" size="icon" onClick={() => openEdit(j)} title="Edytuj"><Pencil className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="icon" onClick={() => setConfirmDeleteId(j.id)} title="Usuń"><Trash2 className="h-4 w-4 text-destructive" /></Button>
                  </>
                )}
              </div>
            )}
          />
        </CardContent>
      </Card>

      <ConfirmDialog
        open={!!confirmDeleteId}
        onOpenChange={(open) => { if (!open) setConfirmDeleteId(null); }}
        title="Usunąć zadanie?"
        description={`Zadanie "${deleteJobName}" zostanie wyrejestrowane z pg_cron i usunięte. Tej operacji nie można cofnąć.`}
        confirmLabel="Usuń zadanie"
        onConfirm={async () => {
          if (confirmDeleteId) await handleDelete(confirmDeleteId);
          setConfirmDeleteId(null);
        }}
      />

      {/* Formularz zadania */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editId ? 'Edytuj zadanie' : 'Nowe zadanie'}</DialogTitle>
            <DialogDescription>Polecenie SQL uruchamiane cyklicznie przez pg_cron. Operacja dostępna tylko dla super admina.</DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(handleSave)} noValidate className="space-y-4">
              <FormField control={form.control} name="key" render={({ field }) => (
                <FormItem>
                  <FormLabel>Klucz</FormLabel>
                  <FormControl><Input placeholder="np. cleanup_audit_logs" {...field} disabled={!!editId} /></FormControl>
                  <FormDescription>Unikalny identyfikator zadania (nazwa w pg_cron). Niezmienny po utworzeniu.</FormDescription>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="name" render={({ field }) => (
                <FormItem><FormLabel>Nazwa</FormLabel><FormControl><Input placeholder="np. Czyszczenie logów audytu" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="description" render={({ field }) => (
                <FormItem><FormLabel>Opis (opcjonalny)</FormLabel><FormControl><Textarea rows={2} placeholder="Do czego służy zadanie" {...field} /></FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={form.control} name="schedule" render={({ field }) => (
                <FormItem>
                  <FormLabel>Harmonogram (cron)</FormLabel>
                  <FormControl><Input placeholder="np. 0 3 * * *  (codziennie o 3:00)" {...field} /></FormControl>
                  <FormDescription>Składnia cron (min godz dzień mies dzień_tyg) lub interwał, np. „30 seconds”.</FormDescription>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="command" render={({ field }) => (
                <FormItem>
                  <FormLabel>Polecenie SQL</FormLabel>
                  <FormControl><Textarea rows={3} placeholder="np. DELETE FROM public.audit_logs WHERE created_at < now() - interval '90 days';" {...field} /></FormControl>
                  <FormDescription>Wykonywane z uprawnieniami właściciela zadania cron. Używaj ostrożnie.</FormDescription>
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

      {/* Historia uruchomień */}
      <Dialog open={!!historyJob} onOpenChange={(open) => { if (!open) setHistoryJob(null); }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Historia uruchomień: {historyJob?.name}</DialogTitle>
            <DialogDescription>Ostatnie uruchomienia zadania (pg_cron).</DialogDescription>
          </DialogHeader>
          {runsLoading ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Ładowanie…</p>
          ) : runs.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Brak zarejestrowanych uruchomień.</p>
          ) : (
            <div className="space-y-2">
              {runs.map((run) => (
                <div key={run.runid} className="rounded-md border p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <StatusBadge variant="webhook" status={run.status === 'succeeded' ? 'active' : 'inactive'} />
                    <span className="text-xs text-muted-foreground">{formatTime(run.start_time)}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">Status: {run.status} · zakończono: {formatTime(run.end_time)}</p>
                  {run.return_message && <p className="mt-1 break-words text-xs">{run.return_message}</p>}
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
