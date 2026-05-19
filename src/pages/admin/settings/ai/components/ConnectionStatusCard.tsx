import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CheckCircle2, XCircle } from 'lucide-react';
import type { ConnectionTestResult } from '@/features/ai-providers/types';

function formatDate(value: string | null) {
  if (!value) return '—';
  return new Date(value).toLocaleString('pl-PL');
}

export function ConnectionStatusCard({ connection }: { connection: ConnectionTestResult }) {
  const success = connection.success === true;
  const failure = connection.success === false;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {success && <CheckCircle2 className="h-5 w-5 text-emerald-500" />}
          {failure && <XCircle className="h-5 w-5 text-destructive" />}
          Status połączenia
        </CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <Row label="Ostatni test" value={formatDate(connection.checked_at)} />
          <Row
            label="Wynik"
            value={
              connection.success === null
                ? 'Brak testu'
                : success
                  ? 'Sukces'
                  : 'Błąd'
            }
          />
          <Row
            label="Czas odpowiedzi"
            value={connection.latency_ms != null ? `${connection.latency_ms} ms` : '—'}
          />
          <Row label="Kod błędu" value={connection.error_code ?? '—'} />
          <Row label="Ostatni sukces" value={formatDate(connection.last_success_at)} />
          <Row label="Ostatnia porażka" value={formatDate(connection.last_failure_at)} />
          {connection.error_message && (
            <div className="sm:col-span-2">
              <dt className="text-xs uppercase tracking-wide text-muted-foreground">Komunikat błędu</dt>
              <dd className="mt-1 rounded border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive">
                {connection.error_message}
              </dd>
            </div>
          )}
        </dl>
      </CardContent>
    </Card>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
