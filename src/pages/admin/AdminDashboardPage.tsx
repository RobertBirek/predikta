import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminUsersApi, type AdminUser } from '@/lib/adminUsersApi';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Users, FolderOpen, Shield, Loader2, ClipboardList, TrendingUp } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { format, subMonths, startOfMonth, isAfter } from 'date-fns';
import { pl } from 'date-fns/locale';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';

const ROLE_COLORS = ['hsl(var(--primary))', 'hsl(var(--secondary))', 'hsl(var(--muted-foreground))'];

export default function AdminDashboardPage() {
  const navigate = useNavigate();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [groupCount, setGroupCount] = useState<number | null>(null);
  const [auditCount, setAuditCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetch = async () => {
      try {
        const usersData = await adminUsersApi.listUsers();
        setUsers(usersData.users);
      } catch { setUsers([]); }
      const { count: gc } = await supabase.from('groups').select('*', { count: 'exact', head: true });
      setGroupCount(gc || 0);
      const { count: ac } = await supabase.from('audit_logs').select('*', { count: 'exact', head: true });
      setAuditCount(ac || 0);
      setLoading(false);
    };
    fetch();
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
      <div className="grid gap-4 md:grid-cols-4">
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
      </div>

      {/* Charts row */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center gap-2 pb-2">
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
            <CardTitle className="text-sm font-medium">Rejestracje (ostatnie 6 miesięcy)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[200px]">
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
