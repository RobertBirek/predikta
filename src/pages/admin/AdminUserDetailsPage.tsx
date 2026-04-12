import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { adminUsersApi, type AdminUser } from '@/lib/adminUsersApi';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Bell, ClipboardList, FolderOpen, Shield, User, Mail, Phone, Building2, Calendar, Key, Settings } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { EmptyState } from '@/features/shared/ui/states/EmptyState';
import { StatusBadge } from '@/features/shared/ui/StatusBadge';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { formatDistanceToNow } from 'date-fns';
import { pl } from 'date-fns/locale';

type NotificationRow = { id: string; title: string; type: string; created_at: string; is_read: boolean };
type ActivityRow = { id: string; action: string; created_at: string; details: Record<string, unknown> | null };

export default function AdminUserDetailsPage() {
  const { userId } = useParams();
  const navigate = useNavigate();
  const [user, setUser] = useState<AdminUser | null>(null);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [activity, setActivity] = useState<ActivityRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      if (!userId) return;
      const [{ users }, { data: notifData }, { data: activityData }] = await Promise.all([
        adminUsersApi.listUsers(),
        supabase.from('notifications').select('id, title, type, created_at, is_read').eq('user_id', userId).order('created_at', { ascending: false }).limit(20),
        supabase.from('audit_logs').select('id, action, created_at, details').eq('user_id', userId).order('created_at', { ascending: false }).limit(30),
      ]);

      setUser(users.find((candidate) => candidate.id === userId) ?? null);
      setNotifications((notifData as NotificationRow[]) ?? []);
      setActivity((activityData as ActivityRow[]) ?? []);
      setLoading(false);
    };

    load();
  }, [userId]);

  const fullName = useMemo(() => {
    if (!user) return '';
    return `${user.profile?.first_name || ''} ${user.profile?.last_name || ''}`.trim();
  }, [user]);

  if (loading) {
    return <LoadingState title="Ładowanie profilu użytkownika" />;
  }

  if (!user) {
    return <EmptyState title="Nie znaleziono użytkownika" description="Sprawdź poprawność identyfikatora użytkownika." />;
  }

  const status = user.profile?.deleted_at ? 'deleted' : (user.profile?.account_status ?? 'inactive');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Szczegóły użytkownika"
        description={fullName || user.email}
        actions={
          <Button variant="outline" onClick={() => navigate('/admin/users')}>
            <ArrowLeft className="h-4 w-4 mr-2" /> Powrót do listy
          </Button>
        }
      />

      {/* User summary card */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex items-start gap-4">
            <Avatar className="h-16 w-16">
              <AvatarImage src={user.profile?.avatar_url || undefined} />
              <AvatarFallback className="text-lg">
                {`${user.profile?.first_name?.[0] || ''}${user.profile?.last_name?.[0] || ''}`.toUpperCase() || '?'}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-3 mb-1">
                <h2 className="text-lg font-semibold">{fullName || 'Brak danych'}</h2>
                <StatusBadge variant="account" status={status} />
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
                <span className="flex items-center gap-1.5"><Mail className="h-3.5 w-3.5" />{user.email}</span>
                {user.profile?.phone && <span className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5" />{user.profile.phone}</span>}
                {user.profile?.company_name && <span className="flex items-center gap-1.5"><Building2 className="h-3.5 w-3.5" />{user.profile.company_name}</span>}
                <span className="flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5" />Rejestracja: {new Date(user.created_at).toLocaleDateString('pl-PL')}</span>
              </div>
              <div className="flex items-center gap-2 mt-2">
                {user.roles.map((role) => <Badge key={role} variant="secondary">{role}</Badge>)}
                {user.groups.map((group) => <Badge key={group.id} variant="outline">{group.name}</Badge>)}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="profile" className="space-y-4">
        <TabsList>
          <TabsTrigger value="profile" className="gap-1.5"><User className="h-3.5 w-3.5" /> Profil</TabsTrigger>
          <TabsTrigger value="activity" className="gap-1.5"><ClipboardList className="h-3.5 w-3.5" /> Aktywność</TabsTrigger>
          <TabsTrigger value="notifications" className="gap-1.5"><Bell className="h-3.5 w-3.5" /> Powiadomienia</TabsTrigger>
          <TabsTrigger value="permissions" className="gap-1.5" disabled><Key className="h-3.5 w-3.5" /> Uprawnienia</TabsTrigger>
          <TabsTrigger value="settings" className="gap-1.5" disabled><Settings className="h-3.5 w-3.5" /> Ustawienia</TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Dane konta</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Email</span>
                  <span className="font-medium">{user.email}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Status</span>
                  <StatusBadge variant="account" status={status} />
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Rejestracja</span>
                  <span>{new Date(user.created_at).toLocaleString('pl-PL')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Ostatnie logowanie</span>
                  <span>{user.last_sign_in_at ? new Date(user.last_sign_in_at).toLocaleString('pl-PL') : '—'}</span>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Dane kontaktowe</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Telefon</span>
                  <span>{user.profile?.phone || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Firma</span>
                  <span>{user.profile?.company_name || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Adres</span>
                  <span>{user.profile?.address || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Miasto</span>
                  <span>{user.profile?.city || '—'}</span>
                </div>
              </CardContent>
            </Card>

            {/* Groups card */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2"><FolderOpen className="h-4 w-4" /> Grupy</CardTitle>
              </CardHeader>
              <CardContent>
                {user.groups.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Użytkownik nie należy do żadnej grupy.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {user.groups.map((g) => <Badge key={g.id} variant="outline">{g.name}</Badge>)}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Roles card */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2"><Shield className="h-4 w-4" /> Role</CardTitle>
              </CardHeader>
              <CardContent>
                {user.roles.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Brak przypisanych ról.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {user.roles.map((role) => <Badge key={role} variant="secondary">{role}</Badge>)}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="activity">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2"><ClipboardList className="h-4 w-4" /> Ostatnia aktywność</CardTitle>
              <CardDescription>Ostatnie 30 akcji użytkownika w systemie</CardDescription>
            </CardHeader>
            <CardContent>
              {activity.length === 0 ? (
                <EmptyState title="Brak aktywności" description="Ten użytkownik nie ma jeszcze żadnej aktywności." />
              ) : (
                <div className="space-y-2">
                  {activity.map((item) => (
                    <div key={item.id} className="flex items-center justify-between rounded-md border p-3">
                      <div>
                        <p className="text-sm font-medium">{item.action}</p>
                        {item.details && Object.keys(item.details).length > 0 && (
                          <p className="text-xs text-muted-foreground mt-0.5 truncate max-w-md">
                            {Object.entries(item.details).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(', ')}
                          </p>
                        )}
                      </div>
                      <span className="text-xs text-muted-foreground whitespace-nowrap ml-4">
                        {formatDistanceToNow(new Date(item.created_at), { addSuffix: true, locale: pl })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notifications">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2"><Bell className="h-4 w-4" /> Powiadomienia</CardTitle>
              <CardDescription>Ostatnie 20 powiadomień użytkownika</CardDescription>
            </CardHeader>
            <CardContent>
              {notifications.length === 0 ? (
                <EmptyState title="Brak powiadomień" description="Ten użytkownik nie ma żadnych powiadomień." />
              ) : (
                <div className="space-y-2">
                  {notifications.map((item) => (
                    <div key={item.id} className="flex items-center justify-between rounded-md border p-3">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium">{item.title}</p>
                        {!item.is_read && <Badge variant="secondary" className="text-xs">Nowe</Badge>}
                      </div>
                      <span className="text-xs text-muted-foreground whitespace-nowrap ml-4">
                        {formatDistanceToNow(new Date(item.created_at), { addSuffix: true, locale: pl })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Placeholder tabs — content will come in future versions */}
        <TabsContent value="permissions">
          <EmptyState title="Uprawnienia użytkownika" description="Widok szczegółowych uprawnień zostanie dodany w przyszłej wersji." />
        </TabsContent>
        <TabsContent value="settings">
          <EmptyState title="Ustawienia użytkownika" description="Zarządzanie indywidualnymi ustawieniami użytkownika pojawi się w przyszłej wersji." />
        </TabsContent>
      </Tabs>
    </div>
  );
}
