import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Loader2, LogIn, LogOut, UserCog, Shield, FolderOpen, Palette, Settings } from 'lucide-react';

type AuditLog = {
  id: string;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  details: Record<string, any> | null;
  created_at: string;
  ip_address: string | null;
};

const ACTION_CONFIG: Record<string, { label: string; icon: React.ElementType; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  'user.login': { label: 'Logowanie', icon: LogIn, variant: 'default' },
  'user.logout': { label: 'Wylogowanie', icon: LogOut, variant: 'secondary' },
  'profile.updated': { label: 'Zmiana profilu', icon: UserCog, variant: 'outline' },
  'user.role_changed': { label: 'Zmiana roli', icon: Shield, variant: 'secondary' },
  'user.groups_changed': { label: 'Zmiana grup', icon: FolderOpen, variant: 'secondary' },
  'user.activated': { label: 'Aktywacja konta', icon: LogIn, variant: 'default' },
  'user.deactivated': { label: 'Dezaktywacja konta', icon: LogOut, variant: 'destructive' },
  'user.password_reset': { label: 'Reset hasła', icon: Shield, variant: 'outline' },
  'settings.updated': { label: 'Zmiana ustawień', icon: Settings, variant: 'outline' },
  'branding.updated': { label: 'Zmiana brandingu', icon: Palette, variant: 'outline' },
};

export default function UserLogsPage() {
  const { user } = useAuth();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    const fetchLogs = async () => {
      const { data } = await supabase
        .from('audit_logs')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(100);
      if (data) setLogs(data as AuditLog[]);
      setLoading(false);
    };
    fetchLogs();
  }, [user]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Logi aktywności</h1>
        <p className="text-muted-foreground mt-1">Historia Twoich działań w systemie</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Historia</CardTitle>
          <CardDescription>Ostatnie 100 zdarzeń</CardDescription>
        </CardHeader>
        <CardContent>
          {logs.length === 0 ? (
            <p className="text-sm text-muted-foreground">Brak zarejestrowanych zdarzeń</p>
          ) : (
            <div className="space-y-2">
              {logs.map((log) => {
                const config = ACTION_CONFIG[log.action] || {
                  label: log.action,
                  icon: Settings,
                  variant: 'outline' as const,
                };
                const Icon = config.icon;

                return (
                  <div
                    key={log.id}
                    className="flex items-center gap-3 rounded-lg border p-3"
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-muted">
                      <Icon className="h-4 w-4 text-muted-foreground" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <Badge variant={config.variant}>{config.label}</Badge>
                        {log.details && Object.keys(log.details).length > 0 && (
                          <span className="text-xs text-muted-foreground truncate">
                            {log.action === 'user.login' && log.details.method
                              ? `metoda: ${log.details.method}`
                              : JSON.stringify(log.details).slice(0, 60)}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                      {new Date(log.created_at).toLocaleString('pl-PL', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
