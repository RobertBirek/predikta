import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { Construction, Loader2 } from 'lucide-react';
import { useMaintenanceMode } from '@/hooks/useMaintenanceMode';

export default function MaintenanceSettingsPage() {
  const { maintenance, loading, setMaintenanceMode } = useMaintenanceMode();
  const [enabled, setEnabled] = useState(false);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setEnabled(maintenance.enabled);
    setMessage(maintenance.message || '');
  }, [maintenance]);

  const handleSave = async () => {
    setSaving(true);
    const { error } = await setMaintenanceMode(enabled, message);
    if (error) {
      toast.error('Nie udało się zapisać ustawień');
    } else {
      toast.success(enabled ? 'Tryb konserwacji włączony' : 'Tryb konserwacji wyłączony');
    }
    setSaving(false);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Construction className="h-5 w-5" />
            Tryb konserwacji
          </CardTitle>
          <CardDescription>
            Po włączeniu, użytkownicy (poza administratorami) zobaczą stronę serwisową i nie będą mieli dostępu do aplikacji.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center justify-between">
            <Label htmlFor="maintenance-toggle" className="cursor-pointer">
              <div>
                <p className="text-sm font-medium">Włącz tryb konserwacji</p>
                <p className="text-xs text-muted-foreground">Blokuje dostęp dla zwykłych użytkowników</p>
              </div>
            </Label>
            <Switch
              id="maintenance-toggle"
              checked={enabled}
              onCheckedChange={setEnabled}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="maintenance-msg">Komunikat dla użytkowników (opcjonalny)</Label>
            <Textarea
              id="maintenance-msg"
              placeholder="Trwają prace konserwacyjne. Prosimy spróbować ponownie później."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={3}
            />
          </div>

          <Button onClick={handleSave} disabled={saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Zapisz
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
