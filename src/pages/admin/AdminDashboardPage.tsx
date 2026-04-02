import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminUsersApi } from '@/lib/adminUsersApi';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Users, FolderOpen, Shield, Loader2 } from 'lucide-react';

export default function AdminDashboardPage() {
  const navigate = useNavigate();
  const [userCount, setUserCount] = useState<number | null>(null);
  const [groupCount, setGroupCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetch = async () => {
      try {
        const usersData = await adminUsersApi.listUsers();
        setUserCount(usersData.users.length);
      } catch { setUserCount(0); }
      const { count } = await supabase.from('groups').select('*', { count: 'exact', head: true });
      setGroupCount(count || 0);
      setLoading(false);
    };
    fetch();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Panel administracyjny</h1>
        <p className="text-muted-foreground mt-1">Przegląd systemu</p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="cursor-pointer hover:bg-muted/50 transition-colors" onClick={() => navigate('/admin/users')}>
            <CardHeader className="flex flex-row items-center gap-3 pb-2">
              <Users className="h-5 w-5 text-muted-foreground" />
              <CardTitle className="text-sm font-medium">Użytkownicy</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold">{userCount}</p>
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
        </div>
      )}
    </div>
  );
}
