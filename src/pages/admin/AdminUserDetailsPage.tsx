import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { adminUsersApi, type AdminUser } from '@/lib/adminUsersApi';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Bell, ClipboardList, FolderOpen, Shield, User } from 'lucide-react';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { EmptyState } from '@/features/shared/ui/states/EmptyState';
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

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Szczegóły użytkownika</h1>
          <p className="text-muted-foreground mt-1">{fullName || user.email}</p>
        </div>
        <Button variant="outline" onClick={() => navigate('/admin/users')}>
          <ArrowLeft className="h-4 w-4 mr-2" /> Powrót do listy
        </Button>
      </div>

      <Tabs defaultValue="profile" className="space-y-4">
        <TabsList className="grid w-full grid-cols-5">
          <TabsTrigger value="profile">Profil</TabsTrigger>
          <TabsTrigger value="roles">Role</TabsTrigger>
          <TabsTrigger value="groups">Grupy</TabsTrigger>
          <TabsTrigger value="activity">Aktywność</TabsTrigger>
          <TabsTrigger value="notifications">Powiadomienia</TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><User className="h-5 w-5" /> Profil</CardTitle></CardHeader>
            <CardContent className="grid md:grid-cols-2 gap-4 text-sm">
              <p><span className="text-muted-foreground">Email:</span> {user.email}</p>
              <p><span className="text-muted-foreground">Status:</span> {user.profile?.account_status || '—'}</p>
              <p><span className="text-muted-foreground">Telefon:</span> {user.profile?.phone || '—'}</p>
              <p><span className="text-muted-foreground">Firma:</span> {user.profile?.company_name || '—'}</p>
              <p><span className="text-muted-foreground">Rejestracja:</span> {new Date(user.created_at).toLocaleString('pl-PL')}</p>
              <p><span className="text-muted-foreground">Ostatnie logowanie:</span> {user.last_sign_in_at ? new Date(user.last_sign_in_at).toLocaleString('pl-PL') : 'Brak'}</p>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="roles">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><Shield className="h-5 w-5" /> Role</CardTitle></CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {user.roles.map((role) => <Badge key={role}>{role}</Badge>)}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="groups">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><FolderOpen className="h-5 w-5" /> Grupy</CardTitle></CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {user.groups.length === 0 ? <p className="text-sm text-muted-foreground">Użytkownik nie należy do żadnej grupy.</p> : user.groups.map((group) => <Badge key={group.id} variant="outline">{group.name}</Badge>)}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="activity">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><ClipboardList className="h-5 w-5" /> Aktywność</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {activity.length === 0 ? <p className="text-sm text-muted-foreground">Brak aktywności.</p> : activity.map((item) => (
                <div key={item.id} className="border rounded-md p-3 text-sm">
                  <p className="font-medium">{item.action}</p>
                  <p className="text-muted-foreground text-xs">{formatDistanceToNow(new Date(item.created_at), { addSuffix: true, locale: pl })}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notifications">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><Bell className="h-5 w-5" /> Powiadomienia</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {notifications.length === 0 ? <p className="text-sm text-muted-foreground">Brak powiadomień.</p> : notifications.map((item) => (
                <div key={item.id} className="border rounded-md p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium">{item.title}</p>
                    {!item.is_read && <Badge variant="secondary">Nowe</Badge>}
                  </div>
                  <p className="text-muted-foreground text-xs">{formatDistanceToNow(new Date(item.created_at), { addSuffix: true, locale: pl })}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
