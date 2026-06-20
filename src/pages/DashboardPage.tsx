import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useProfile } from '@/hooks/useProfile';
import { useUserRole } from '@/hooks/useUserRole';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { User, Shield, Calendar, LogIn, FolderOpen, Bell, UserCog, Settings, BellRing, ClipboardList, LogOut, CreditCard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '@/features/shared/ui/PageHeader';

type Notification = {
  id: string;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
};

type ActivitySummary = {
  logins: number;
  logouts: number;
  profileChanges: number;
  roleChanges: number;
  total: number;
};

export default function DashboardPage() {
  const { user } = useAuth();
  const { profile } = useProfile();
  const { roles } = useUserRole();
  const navigate = useNavigate();
  const [groups, setGroups] = useState<string[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [activity, setActivity] = useState<ActivitySummary>({ logins: 0, logouts: 0, profileChanges: 0, roleChanges: 0, total: 0 });

  useEffect(() => {
    if (!user) return;
    const fetchGroups = async () => {
      const { data } = await supabase
        .from('user_groups')
        .select('group_id, groups(name)')
        .eq('user_id', user.id);
      if (data) setGroups(data.map((g: { group_id: string; groups: { name: string } | null }) => g.groups?.name).filter((n): n is string => !!n));
    };
    const fetchNotifications = async () => {
      const { data } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(5);
      if (data) setNotifications(data as Notification[]);
    };
    const fetchActivity = async () => {
      const { data } = await supabase
        .from('audit_logs')
        .select('action')
        .eq('user_id', user.id);
      if (data) {
        const logins = data.filter(d => d.action === 'user.login').length;
        const logouts = data.filter(d => d.action === 'user.logout').length;
        const profileChanges = data.filter(d => d.action === 'profile.updated').length;
        const roleChanges = data.filter(d => d.action === 'user.role_changed').length;
        setActivity({ logins, logouts, profileChanges, roleChanges, total: data.length });
      }
    };
    fetchGroups();
    fetchNotifications();
    fetchActivity();
  }, [user]);

  const activityItems = [
    { label: 'Logowania', value: activity.logins, icon: LogIn },
    { label: 'Wylogowania', value: activity.logouts, icon: LogOut },
    { label: 'Zmiany profilu', value: activity.profileChanges, icon: UserCog },
    { label: 'Zmiany roli', value: activity.roleChanges, icon: Shield },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Witaj, ${profile?.first_name || 'Użytkowniku'}!`}
        description="Twój panel użytkownika"
      />

      <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
        {[
          { label: 'Profil', icon: UserCog, to: '/profile' },
          { label: 'Ustawienia', icon: Settings, to: '/settings' },
          { label: 'Płatności', icon: CreditCard, to: '/payments' },
          { label: 'Powiadomienia', icon: BellRing, to: '/notifications' },
          { label: 'Logi', icon: ClipboardList, to: '/logs' },
        ].map((item) => (
          <Button
            key={item.to}
            variant="outline"
            className="h-auto flex flex-col items-center gap-2 py-4"
            onClick={() => navigate(item.to)}
          >
            <item.icon className="h-5 w-5 text-primary" />
            <span className="text-sm">{item.label}</span>
          </Button>
        ))}
      </div>

      {/* Activity summary */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div className="flex items-center gap-3">
            <ClipboardList className="h-5 w-5 text-muted-foreground" />
            <div>
              <CardTitle className="text-sm font-medium">Podsumowanie aktywności</CardTitle>
              <CardDescription>Łącznie {activity.total} zdarzeń</CardDescription>
            </div>
          </div>
          <button onClick={() => navigate('/logs')} className="text-sm text-primary hover:underline">
            Zobacz logi
          </button>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {activityItems.map((item) => (
              <div key={item.label} className="flex items-center gap-3 rounded-lg border p-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-muted flex-shrink-0">
                  <item.icon className="h-4 w-4 text-muted-foreground" />
                </div>
                <div>
                  <p className="text-lg font-semibold text-foreground">{item.value}</p>
                  <p className="text-xs text-muted-foreground">{item.label}</p>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center gap-3 pb-2">
            <User className="h-5 w-5 text-muted-foreground" />
            <div>
              <CardTitle className="text-sm font-medium">Konto</CardTitle>
              <CardDescription>{user?.email}</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <Badge variant={profile?.account_status === 'active' ? 'default' : 'destructive'}>
              {profile?.account_status === 'active' ? 'Aktywne' : profile?.account_status === 'suspended' ? 'Zawieszone' : profile?.account_status === 'invited' ? 'Zaproszone' : 'Nieaktywne'}
            </Badge>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center gap-3 pb-2">
            <Shield className="h-5 w-5 text-muted-foreground" />
            <div>
              <CardTitle className="text-sm font-medium">Role</CardTitle>
              <CardDescription>Twoje uprawnienia</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex gap-1 flex-wrap">
            {roles.map((r) => (
              <Badge key={r} variant="secondary">{r}</Badge>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center gap-3 pb-2">
            <Calendar className="h-5 w-5 text-muted-foreground" />
            <div>
              <CardTitle className="text-sm font-medium">Rejestracja</CardTitle>
              <CardDescription>Data utworzenia konta</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-sm">
              {user?.created_at ? new Date(user.created_at).toLocaleDateString('pl-PL') : '—'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center gap-3 pb-2">
            <LogIn className="h-5 w-5 text-muted-foreground" />
            <div>
              <CardTitle className="text-sm font-medium">Ostatnie logowanie</CardTitle>
              <CardDescription>Data ostatniego logowania</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-sm">
              {user?.last_sign_in_at
                ? new Date(user.last_sign_in_at).toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' })
                : '—'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center gap-3 pb-2">
            <FolderOpen className="h-5 w-5 text-muted-foreground" />
            <div>
              <CardTitle className="text-sm font-medium">Grupy</CardTitle>
              <CardDescription>Przypisane grupy</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex gap-1 flex-wrap">
            {groups.length > 0 ? groups.map((g) => (
              <Badge key={g} variant="outline">{g}</Badge>
            )) : (
              <p className="text-sm text-muted-foreground">Brak przypisanych grup</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div className="flex items-center gap-3">
            <Bell className="h-5 w-5 text-muted-foreground" />
            <div>
              <CardTitle className="text-sm font-medium">Ostatnie powiadomienia</CardTitle>
              <CardDescription>Twoje najnowsze powiadomienia</CardDescription>
            </div>
          </div>
          <button
            onClick={() => navigate('/notifications')}
            className="text-sm text-primary hover:underline"
          >
            Zobacz wszystkie
          </button>
        </CardHeader>
        <CardContent>
          {notifications.length > 0 ? (
            <div className="space-y-3">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`flex items-start gap-3 rounded-lg border p-3 ${!n.is_read ? 'bg-accent/30' : ''}`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium truncate">{n.title}</p>
                      {!n.is_read && (
                        <span className="h-2 w-2 rounded-full bg-primary flex-shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{n.message}</p>
                  </div>
                  <span className="text-xs text-muted-foreground whitespace-nowrap">
                    {new Date(n.created_at).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' })}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Brak powiadomień</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
