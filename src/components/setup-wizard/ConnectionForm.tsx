import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/PasswordInput";
import type { SupabaseType } from "@/hooks/useSetupWizard";

type ConnectionFormProps = {
  sbUrl: string;
  sbAnonKey: string;
  sbServiceKey: string;
  setupToken: string;
  envDetected: boolean;
  envUrl: string | null;
  envAnonKey: string | null;
  sbType: SupabaseType;
  onChangeUrl: (value: string) => void;
  onChangeAnonKey: (value: string) => void;
  onChangeServiceKey: (value: string) => void;
  onChangeSetupToken: (value: string) => void;
};

export default function ConnectionForm({
  sbUrl, sbAnonKey, sbServiceKey, setupToken,
  envDetected, envUrl, envAnonKey, sbType,
  onChangeUrl, onChangeAnonKey, onChangeServiceKey, onChangeSetupToken,
}: ConnectionFormProps) {
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="sb-url">Supabase URL</Label>
        <Input
          id="sb-url"
          value={sbUrl}
          onChange={(e) => onChangeUrl(e.target.value)}
          placeholder={sbType === "cloud" ? "https://xyz.supabase.co" : "https://supabase.my-server.com"}
          readOnly={envDetected && sbUrl === envUrl}
          className={envDetected && sbUrl === envUrl ? "bg-muted" : ""}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="sb-anon-key">Anon / Publishable Key</Label>
        <PasswordInput
          id="sb-anon-key"
          value={sbAnonKey}
          onChange={(e) => onChangeAnonKey(e.target.value)}
          placeholder="eyJ..."
          readOnly={envDetected && sbAnonKey === envAnonKey}
          className={envDetected && sbAnonKey === envAnonKey ? "bg-muted" : ""}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="sb-key">Service Role Key</Label>
        <PasswordInput
          id="sb-key"
          value={sbServiceKey}
          onChange={(e) => onChangeServiceKey(e.target.value)}
          placeholder="eyJ..."
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="setup-token">Setup token opcjonalnie</Label>
        <PasswordInput
          id="setup-token"
          value={setupToken}
          onChange={(e) => onChangeSetupToken(e.target.value)}
          placeholder="Wymagany, jeśli ustawiono BOOTSTRAP_SETUP_TOKEN"
        />
      </div>
    </div>
  );
}
