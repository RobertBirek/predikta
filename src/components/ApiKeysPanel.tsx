import { useEffect, useMemo, useState } from "react";
import { Copy, KeyRound, Loader2, Pencil, Plus, RotateCw, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/features/shared/ui/ConfirmDialog";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";
import { LoadingState } from "@/features/shared/ui/states/LoadingState";
import { notify, MSG } from "@/features/shared/helpers/messages";
import {
  createApiKey,
  listApiKeys,
  revokeApiKey,
  rotateApiKey,
  updateApiKey,
  type ApiKeySafe,
  type ApiKeyScope,
} from "@/lib/apiKeysApi";

const SCOPE_OPTIONS: Array<{ value: ApiKeyScope; label: string }> = [
  { value: "read", label: "Read" },
  { value: "write", label: "Write" },
  { value: "admin", label: "Admin" },
];

type ApiKeyForm = {
  id?: string;
  name: string;
  ownerUserId: string;
  scopes: ApiKeyScope[];
  isActive: boolean;
  expiresAt: string;
};

const EMPTY_FORM: ApiKeyForm = {
  name: "",
  ownerUserId: "",
  scopes: ["read"],
  isActive: true,
  expiresAt: "",
};

function formatDate(value: string | null): string {
  if (!value) return "Brak";
  return new Intl.DateTimeFormat("pl-PL", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function toDateTimeLocal(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function toIsoOrNull(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function statusVariant(apiKey: ApiKeySafe): "default" | "secondary" | "destructive" {
  if (apiKey.revoked_at) return "destructive";
  if (!apiKey.is_active) return "secondary";
  if (apiKey.expires_at && new Date(apiKey.expires_at).getTime() <= Date.now()) return "destructive";
  return "default";
}

function statusLabel(apiKey: ApiKeySafe): string {
  if (apiKey.revoked_at) return "Unieważniony";
  if (!apiKey.is_active) return "Wyłączony";
  if (apiKey.expires_at && new Date(apiKey.expires_at).getTime() <= Date.now()) return "Wygasł";
  return "Aktywny";
}

type Props = {
  adminMode?: boolean;
};

export default function ApiKeysPanel({ adminMode = false }: Props) {
  const [apiKeys, setApiKeys] = useState<ApiKeySafe[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [secretDialogOpen, setSecretDialogOpen] = useState(false);
  const [secret, setSecret] = useState("");
  const [form, setForm] = useState<ApiKeyForm>(EMPTY_FORM);
  const [confirmRevoke, setConfirmRevoke] = useState<ApiKeySafe | null>(null);
  const [rotatingId, setRotatingId] = useState<string | null>(null);

  const sortedKeys = useMemo(() => apiKeys, [apiKeys]);

  async function refresh() {
    setLoading(true);
    try {
      setApiKeys(await listApiKeys());
    } catch (error) {
      notify.error(MSG.LOAD_ERROR, error instanceof Error ? error.message : undefined);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  function openCreate() {
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  }

  function openEdit(apiKey: ApiKeySafe) {
    setForm({
      id: apiKey.id,
      name: apiKey.name,
      ownerUserId: apiKey.owner_user_id,
      scopes: apiKey.scopes.length ? apiKey.scopes : ["read"],
      isActive: apiKey.is_active,
      expiresAt: toDateTimeLocal(apiKey.expires_at),
    });
    setDialogOpen(true);
  }

  function toggleScope(scope: ApiKeyScope, checked: boolean) {
    setForm((current) => {
      const scopes = checked
        ? [...new Set([...current.scopes, scope])]
        : current.scopes.filter((item) => item !== scope);
      return { ...current, scopes: scopes.length ? scopes : ["read"] };
    });
  }

  async function handleSave() {
    if (!form.name.trim()) {
      notify.error("Podaj nazwę klucza API.");
      return;
    }

    setSaving(true);
    try {
      if (form.id) {
        await updateApiKey(form.id, {
          name: form.name,
          scopes: form.scopes,
          is_active: form.isActive,
          expires_at: toIsoOrNull(form.expiresAt),
        });
        notify.success(MSG.SAVED);
      } else {
        const result = await createApiKey({
          name: form.name,
          scopes: form.scopes,
          owner_user_id: adminMode && form.ownerUserId.trim() ? form.ownerUserId.trim() : undefined,
          expires_at: toIsoOrNull(form.expiresAt),
        });
        setSecret(result.secret ?? "");
        setSecretDialogOpen(true);
        notify.success(MSG.CREATED, "Klucz API utworzony");
      }
      setDialogOpen(false);
      await refresh();
    } catch (error) {
      notify.error(MSG.SAVE_ERROR, error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  async function handleRotate(apiKey: ApiKeySafe) {
    setRotatingId(apiKey.id);
    try {
      const result = await rotateApiKey(apiKey.id);
      setSecret(result.secret ?? "");
      setSecretDialogOpen(true);
      notify.success(MSG.UPDATED, "Klucz API zrotowany");
      await refresh();
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : undefined);
    } finally {
      setRotatingId(null);
    }
  }

  async function handleRevoke() {
    if (!confirmRevoke) return;
    try {
      await revokeApiKey(confirmRevoke.id);
      notify.success(MSG.DELETED, "Klucz API unieważniony");
      setConfirmRevoke(null);
      await refresh();
    } catch (error) {
      notify.error(MSG.ACTION_ERROR, error instanceof Error ? error.message : undefined);
    }
  }

  async function copySecret() {
    await navigator.clipboard.writeText(secret);
    notify.success("Skopiowano klucz API");
  }

  if (loading) {
    return <LoadingState title="Ładowanie kluczy API" />;
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="h-4 w-4" />
              Klucze API
            </CardTitle>
            <CardDescription>
              Zarządzanie kluczami dostępowymi dla integracji zewnętrznych.
            </CardDescription>
          </div>
          <Button onClick={openCreate}>
            <Plus className="mr-2 h-4 w-4" />
            Nowy klucz
          </Button>
        </CardHeader>
        <CardContent>
          {sortedKeys.length === 0 ? (
            <EmptyState title="Brak kluczy API" description="Utwórz pierwszy klucz dla integracji zewnętrznej." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nazwa</TableHead>
                  <TableHead>Prefix</TableHead>
                  <TableHead>Scope</TableHead>
                  {adminMode && <TableHead>Właściciel</TableHead>}
                  <TableHead>Status</TableHead>
                  <TableHead>Ostatnie użycie</TableHead>
                  <TableHead className="text-right">Akcje</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedKeys.map((apiKey) => (
                  <TableRow key={apiKey.id}>
                    <TableCell className="font-medium">{apiKey.name}</TableCell>
                    <TableCell className="font-mono text-xs">{apiKey.key_prefix}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {apiKey.scopes.map((scope) => <Badge key={scope} variant="outline">{scope}</Badge>)}
                      </div>
                    </TableCell>
                    {adminMode && <TableCell className="font-mono text-xs">{apiKey.owner_user_id}</TableCell>}
                    <TableCell>
                      <Badge variant={statusVariant(apiKey)}>{statusLabel(apiKey)}</Badge>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">{formatDate(apiKey.last_used_at)}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" title="Edytuj" aria-label="Edytuj" onClick={() => openEdit(apiKey)} disabled={Boolean(apiKey.revoked_at)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" title="Rotuj" aria-label="Rotuj" onClick={() => void handleRotate(apiKey)} disabled={Boolean(apiKey.revoked_at) || rotatingId === apiKey.id}>
                          {rotatingId === apiKey.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCw className="h-4 w-4" />}
                        </Button>
                        <Button variant="ghost" size="icon" title="Unieważnij" aria-label="Unieważnij" onClick={() => setConfirmRevoke(apiKey)} disabled={Boolean(apiKey.revoked_at)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form.id ? "Edytuj klucz API" : "Nowy klucz API"}</DialogTitle>
            <DialogDescription>Ustaw nazwę, scope i opcjonalną datę wygaśnięcia.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="api-key-name">Nazwa</Label>
              <Input id="api-key-name" value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} />
            </div>

            {adminMode && !form.id && (
              <div className="space-y-2">
                <Label htmlFor="api-key-owner">Owner user ID</Label>
                <Input
                  id="api-key-owner"
                  value={form.ownerUserId}
                  onChange={(event) => setForm((current) => ({ ...current, ownerUserId: event.target.value }))}
                  placeholder="Puste = bieżący administrator"
                  className="font-mono"
                />
              </div>
            )}

            <div className="space-y-2">
              <Label>Scope</Label>
              <div className="flex flex-wrap gap-4">
                {SCOPE_OPTIONS.map((scope) => (
                  <label key={scope.value} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={form.scopes.includes(scope.value)}
                      onCheckedChange={(checked) => toggleScope(scope.value, checked === true)}
                    />
                    {scope.label}
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="api-key-expires">Wygasa</Label>
              <Input
                id="api-key-expires"
                type="datetime-local"
                value={form.expiresAt}
                onChange={(event) => setForm((current) => ({ ...current, expiresAt: event.target.value }))}
              />
            </div>

            {form.id && (
              <div className="flex items-center justify-between rounded-md border p-3">
                <Label htmlFor="api-key-active">Aktywny</Label>
                <Switch
                  id="api-key-active"
                  checked={form.isActive}
                  onCheckedChange={(isActive) => setForm((current) => ({ ...current, isActive }))}
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Anuluj</Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Zapisz
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={secretDialogOpen} onOpenChange={setSecretDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nowy sekret klucza API</DialogTitle>
            <DialogDescription>Pełny sekret jest widoczny tylko teraz.</DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Input value={secret} readOnly className="font-mono" />
            <Button type="button" variant="outline" size="icon" title="Kopiuj" aria-label="Kopiuj" onClick={() => void copySecret()}>
              <Copy className="h-4 w-4" />
            </Button>
          </div>
          <DialogFooter>
            <Button onClick={() => setSecretDialogOpen(false)}>Zamknij</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmRevoke)}
        onOpenChange={(open) => {
          if (!open) setConfirmRevoke(null);
        }}
        title="Unieważnić klucz API?"
        description={confirmRevoke ? `Klucz "${confirmRevoke.name}" przestanie działać natychmiast.` : ""}
        confirmLabel="Unieważnij"
        confirmVariant="destructive"
        onConfirm={handleRevoke}
      />
    </div>
  );
}
