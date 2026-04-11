import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminUsersApi, type AdminUser } from '@/lib/adminUsersApi';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Users, FolderOpen, Shield, Loader2, ClipboardList, TrendingUp, Activity, UserPlus, Boxes, Flag, Workflow } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line, AreaChart, Area } from 'recharts';
import { format, subMonths, subDays, startOfMonth, startOfDay, isAfter } from 'date-fns';
import { pl } from 'date-fns/locale';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';

const ROLE_COLORS = ['hsl(var(--primary))', 'hsl(var(--secondary))', 'hsl(var(--muted-foreground))', 'hsl(var(--destructive))'];

type AuditLog = { action: string; created_at: string };

export default function AdminDashboardPage() {
  const navigate = useNavigate();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [groupCount, setGroupCount] = useState<number | null>(null);
  const [auditCount, setAuditCount] = useState<number | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [groupStats, setGroupStats] = useState<{ name: string; members: number }[]>([]);
  const [moduleCount, setModuleCount] = useState<number>(0);
  const [featureFlagCount, setFeatureFlagCount] = useState<number>(0);
  const [workspaceCount, setWorkspaceCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchAll = async () => {
      try {
        const usersData = await adminUsersApi.listUsers();
        setUsers(usersData.users);
      } catch { setUsers([]); }

      const { count: gc } = await supabase.from('groups').select('*', { count: 'exact', head: true });
      setGroupCount(gc || 0);

      const { count: ac } = await supabase.from('audit_logs').select('*', { count: 'exact', head: true });
      setAuditCount(ac || 0);
      const { count: mc } = await supabase.from('system_modules').select('*', { count: 'exact', head: true });
      setModuleCount(mc || 0);
      const { count: fc } = await supabase.from('feature_flags').select('*', { count: 'exact', head: true });
      setFeatureFlagCount(fc || 0);
      const { count: wc } = await supabase.from('workspaces').select('*', { count: 'exact', head: true });
      setWorkspaceCount(wc || 0);

      // Fetch recent audit logs for activity chart (last 30 days)
      const thirtyDaysAgo = subDays(new Date(), 30).toISOString();
      const { data: logs } = await supabase
        .from('audit_logs')
        .select('action, created_at')
        .gte('created_at', thirtyDaysAgo)
        .order('created_at', { ascending: true });
      setAuditLogs(logs || []);

      // Fetch group membership counts
      const { data: groups } = await supabase.from('groups').select('id, name');
      if (groups && groups.length > 0) {
        const stats = await Promise.all(
          groups.map(async (g) => {
            const { count } = await supabase.from('user_groups').select('*', { count: 'exact', head: true }).eq('group_id', g.id);
            return { name: g.name, members: count || 0 };
          })
        );
        setGroupStats(stats.sort((a, b) => b.members - a.members).slice(0, 8));
      }

      setLoading(false);
    };
    fetchAll();
  }, []);

  // Registration chart data (last 6 months)
  const registrationData = useMemo(() => {
    const months: { month: string; count: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const monthStart = startOfMonth(subMonths(new Date(), i));
      const monthEnd = startOfMonth(subMonths(new Date(), i - 1));
      const count = users.filter(u => {
        const d = new Date(u.created_at);
        return isAfter(d, monthStart) && !isAfter(d, monthEnd);
      }).length;
      months.push({ month: format(monthStart, 'MMM yyyy', { locale: pl }), count });
    }
    return months;
  }, [users]);

  // Activity chart (last 14 days)
  const activityData = useMemo(() => {
    const days: { day: string; events: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const dayStart = startOfDay(subDays(new Date(), i));
      const dayEnd = startOfDay(subDays(new Date(), i - 1));
      const events = auditLogs.filter(l => {
        const d = new Date(l.created_at);
        return isAfter(d, dayStart) && !isAfter(d, dayEnd);
      }).length;
      days.push({ day: format(dayStart, 'dd.MM', { locale: pl }), events });
    }
    return days;
  }, [auditLogs]);

  // Action type breakdown
  const actionBreakdown = useMemo(() => {
    const counts: Record<string, number> = {};
    auditLogs.forEach(l => { counts[l.action] = (counts[l.action] || 0) + 1; });
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [auditLogs]);

  // Role distribution
  const roleData = useMemo(() => {
    const counts: Record<string, number> = {};
    users.forEach(u => u.roles.forEach(r => { counts[r] = (counts[r] || 0) + 1; }));
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [users]);

  // Recent users (last 5)
  const recentUsers = useMemo(() => {
    return [...users].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).slice(0, 5);
  }, [users]);

  // New users today
  const newUsersToday = useMemo(() => {
    const todayStart = startOfDay(new Date());
    return users.filter(u => isAfter(new Date(u.created_at), todayStart)).length;
  }, [users]);

  if (loading) {
    return <div className="flex items-center justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Panel administracyjny</h1>
        <p className="text-muted-foreground mt-1">Przegląd systemu</p>
      </div>

      {/* Summary cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-8">
        <Card className="cursor-pointer hover:bg-muted/50 transition-colors" onClick={() => navigate('/admin/users')}>
          <CardHeader className="flex flex-row items-center gap-3 pb-2">
            <Users className="h-5 w-5 text-muted-foreground" />
            <CardTitle className="text-sm font-medium">Użytkownicy</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{users.length}</p>
            <p className="text-xs text-muted-foreground">Zarejestrowanych kont</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center gap-3 pb-2">
            <UserPlus className="h-5 w-5 text-muted-foreground" />
            <CardTitle className="text-sm font-medium">Nowi dziś</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{newUsersToday}</p>
            <p className="text-xs text-muted-foreground">Rejestracje dzisiaj</p>
          </CardContent>
        </Card>

        <Card className="cursor-pointer hover:bg-muted/50 transition-colors" onClick={() => navigate('/admin/groups')}>
          <CardHeader className="flex flex-row items-center gap-3 pb-2">
            <FolderOpen className="h-5 w-5 text-muted-foreground" />
            <CardTitle className="text-sm font-medium">Grupy</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{groupCount}</p>
            <p className="text-xs text-muted-foreground">Grup użytkowników</p>
          </CardContent>
        </Card>

        <Card className="cursor-pointer hover:bg-muted/50 transition-colors" onClick={() => navigate('/admin/roles')}>
          <CardHeader className="flex flex-row items-center gap-3 pb-2">
            <Shield className="h-5 w-5 text-muted-foreground" />
            <CardTitle className="text-sm font-medium">Role</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">3</p>
            <p className="text-xs text-muted-foreground">super_admin, admin, user</p>
          </CardContent>
        </Card>

        <Card className="cursor-pointer hover:bg-muted/50 transition-colors" onClick={() => navigate('/admin/audit-log')}>
          <CardHeader className="flex flex-row items-center gap-3 pb-2">
            <ClipboardList className="h-5 w-5 text-muted-foreground" />
            <CardTitle className="text-sm font-medium">Logi</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{auditCount}</p>
            <p className="text-xs text-muted-foreground">Zdarzeń w systemie</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center gap-3 pb-2">
            <Boxes className="h-5 w-5 text-muted-foreground" />
            <CardTitle className="text-sm font-medium">Moduły</CardTitle>
          </CardHeader>
          <CardContent><p className="text-2xl font-bold">{moduleCount}</p><p className="text-xs text-muted-foreground">Zarejestrowane systemowo</p></CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center gap-3 pb-2">
            <Flag className="h-5 w-5 text-muted-foreground" />
            <CardTitle className="text-sm font-medium">Feature flags</CardTitle>
          </CardHeader>
          <CardContent><p className="text-2xl font-bold">{featureFlagCount}</p><p className="text-xs text-muted-foreground">Placeholder rolloutów</p></CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center gap-3 pb-2">
            <Workflow className="h-5 w-5 text-muted-foreground" />
            <CardTitle className="text-sm font-medium">Workspaces</CardTitle>
          </CardHeader>
          <CardContent><p className="text-2xl font-bold">{workspaceCount}</p><p className="text-xs text-muted-foreground">Placeholder multi-tenant</p></CardContent>
        </Card>
      </div>

      {/* Charts row 1 */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center gap-2 pb-2">
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
            <CardTitle className="text-sm font-medium">Rejestracje (ostatnie 6 miesięcy)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={registrationData}>
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} stroke="hsl(var(--muted-foreground))" />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} stroke="hsl(var(--muted-foreground))" />
                  <Tooltip
                    contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 'var(--radius)' }}
                    labelStyle={{ color: 'hsl(var(--foreground))' }}
                  />
                  <Bar dataKey="count" name="Rejestracje" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center gap-2 pb-2">
            <Activity className="h-4 w-4 text-muted-foreground" />
            <CardTitle className="text-sm font-medium">Aktywność (ostatnie 14 dni)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={activityData}>
                  <XAxis dataKey="day" tick={{ fontSize: 12 }} stroke="hsl(var(--muted-foreground))" />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} stroke="hsl(var(--muted-foreground))" />
                  <Tooltip
                    contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 'var(--radius)' }}
                    labelStyle={{ color: 'hsl(var(--foreground))' }}
                  />
                  <defs>
                    <linearGradient id="activityGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <Area type="monotone" dataKey="events" name="Zdarzenia" stroke="hsl(var(--primary))" fill="url(#activityGradient)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts row 2 */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center gap-2 pb-2">
            <Shield className="h-4 w-4 text-muted-foreground" />
            <CardTitle className="text-sm font-medium">Rozkład ról</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[200px] flex items-center justify-center">
              {roleData.length === 0 ? (
                <p className="text-muted-foreground text-sm">Brak danych</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={roleData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={70} label={({ name, value }) => `${name}: ${value}`}>
                      {roleData.map((_, idx) => (
                        <Cell key={idx} fill={ROLE_COLORS[idx % ROLE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center gap-2 pb-2">
            <ClipboardList className="h-4 w-4 text-muted-foreground" />
            <CardTitle className="text-sm font-medium">Typy zdarzeń (30 dni)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[200px]">
              {actionBreakdown.length === 0 ? (
                <div className="flex items-center justify-center h-full">
                  <p className="text-muted-foreground text-sm">Brak danych</p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={actionBreakdown} layout="vertical">
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                    <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" width={100} />
                    <Tooltip
                      contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 'var(--radius)' }}
                    />
                    <Bar dataKey="value" name="Ilość" fill="hsl(var(--secondary))" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center gap-2 pb-2">
            <FolderOpen className="h-4 w-4 text-muted-foreground" />
            <CardTitle className="text-sm font-medium">Członkowie grup</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[200px]">
              {groupStats.length === 0 ? (
                <div className="flex items-center justify-center h-full">
                  <p className="text-muted-foreground text-sm">Brak grup</p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={groupStats} layout="vertical">
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                    <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" width={100} />
                    <Tooltip
                      contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 'var(--radius)' }}
                    />
                    <Bar dataKey="members" name="Członkowie" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent users */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Ostatnio zarejestrowani użytkownicy</CardTitle>
        </CardHeader>
        <CardContent>
          {recentUsers.length === 0 ? (
            <p className="text-sm text-muted-foreground">Brak użytkowników</p>
          ) : (
            <div className="space-y-3">
              {recentUsers.map(u => (
                <div key={u.id} className="flex items-center gap-3">
                  <Avatar className="h-8 w-8">
                    <AvatarImage src={u.profile?.avatar_url || undefined} />
                    <AvatarFallback className="text-xs">
                      {`${u.profile?.first_name?.[0] || ''}${u.profile?.last_name?.[0] || ''}`.toUpperCase() || '?'}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{u.profile?.first_name} {u.profile?.last_name}</p>
                    <p className="text-xs text-muted-foreground truncate">{u.email}</p>
                  </div>
                  <div className="flex gap-1">
                    {u.roles.map(r => <Badge key={r} variant="secondary" className="text-xs">{r}</Badge>)}
                  </div>
                  <span className="text-xs text-muted-foreground whitespace-nowrap">
                    {new Date(u.created_at).toLocaleDateString('pl-PL')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
