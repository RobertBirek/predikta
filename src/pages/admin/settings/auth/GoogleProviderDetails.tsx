import { useState } from 'react';
import { Copy, ChevronDown, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { notify } from '@/features/shared/helpers/messages';

type GoogleProviderDetailsProps = {
  isConfigured: boolean | null | undefined;
};

export function GoogleProviderDetails({ isConfigured }: GoogleProviderDetailsProps) {
  const [open, setOpen] = useState(false);
  const callbackUrl = `${import.meta.env.VITE_SUPABASE_URL ?? ''}/auth/v1/callback`;

  const copy = () => {
    navigator.clipboard.writeText(callbackUrl);
    notify.success('Skopiowano URL callback');
  };

  return (
    <>
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs text-muted-foreground">Konfiguracja:</span>
        {isConfigured === true ? (
          <Badge
            variant="secondary"
            className="text-xs text-green-700 bg-green-100 dark:bg-green-900/30 dark:text-green-400"
          >
            Skonfigurowany
          </Badge>
        ) : (
          <Badge
            variant="secondary"
            className="text-xs text-amber-700 bg-amber-100 dark:bg-amber-900/30 dark:text-amber-400"
          >
            Wymaga konfiguracji
          </Badge>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-xs font-medium text-muted-foreground">URL callback:</span>
        <div className="flex items-center gap-1 min-w-0">
          <code className="text-xs bg-background border rounded px-1.5 py-0.5 select-all truncate max-w-[420px]">
            {callbackUrl}
          </code>
          <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0" onClick={copy}>
            <Copy className="h-3 w-3" />
          </Button>
        </div>
      </div>

      <p className="text-xs text-muted-foreground flex items-start gap-1.5">
        <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
        W self-hosted Supabase Client ID i Secret ustawiasz przez zmienne środowiskowe GoTrue
        (<code className="text-[11px]">GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID</code>,{' '}
        <code className="text-[11px]">GOTRUE_EXTERNAL_GOOGLE_SECRET</code>). Po zmianie zrestartuj
        kontener <code className="text-[11px]">auth</code>.
      </p>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-xs"
        onClick={() => setOpen((v) => !v)}
      >
        <ChevronDown
          className={`h-3 w-3 mr-1 transition-transform ${open ? 'rotate-180' : ''}`}
        />
        {open ? 'Ukryj instrukcję' : 'Jak skonfigurować?'}
      </Button>

      {open && (
        <ol className="text-xs text-muted-foreground space-y-1 list-decimal list-inside pl-1">
          <li>Wejdź w Google Cloud Console → APIs &amp; Services → Credentials.</li>
          <li>Utwórz OAuth Client ID typu Web application.</li>
          <li>Jako Authorized redirect URI wklej URL callback powyżej.</li>
          <li>
            Skopiuj Client ID i Client Secret do zmiennych GoTrue
            (<code>GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID</code>,{' '}
            <code>GOTRUE_EXTERNAL_GOOGLE_SECRET</code>) i ustaw{' '}
            <code>GOTRUE_EXTERNAL_GOOGLE_ENABLED=true</code>.
          </li>
          <li>Zrestartuj kontener auth, następnie włącz providera tutaj.</li>
        </ol>
      )}
    </>
  );
}
