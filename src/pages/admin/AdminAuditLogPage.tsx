import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Loader2, Search, ClipboardList, Download } from 'lucide-react';
import TablePagination from '@/components/admin/TablePagination';
import { format } from 'date-fns';
import { pl } from 'date-fns/locale';
import { Button } from '@/components/ui/button';
import { exportAuditLogsToCsv } from '@/lib/csvExport';

type AuditLog = {
  id: string;
  user_id: string;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  details: Record<string, any>;
  ip_address: string | null;
  created_at: string;
};

type UserInfo = { id: string; email: string; first_name: string; last_name: string };

const ACTION_LABELS: Record<string, string> = {
  'user.login': 'Logowanie',
  'user.logout': 'Wylogowanie',
  'user.created': 'Utworzenie użytkownika',
  'user.invited': 'Zaproszenie',
  'user.activated': 'Aktywacja konta',
  'user.deactivated': 'Dezaktywacja konta',
  'user.soft_deleted': 'Usunięcie konta',
  'user.restored': 'Przywrócenie konta',
  'user.password_reset': 'Reset hasła',
  'user.role_changed': 'Zmiana roli',
  'user.groups_changed': 'Zmiana grup',
  'settings.updated': 'Zmiana ustawień',
  'branding.updated': 'Zmiana brandingu',
  'profile.updated': 'Aktualizacja profilu',
};

const ACTION_COLORS: Record<string, string> = {
  'user.login': 'default',
  'user.created': 'default',
  'user.activated': 'default',
  'user.deactivated': 'secondary',
  'user.soft_deleted': 'destructive',
  'user.restored': 'default',
  'user.role_changed': 'outline',
  'settings.updated': 'outline',
};

export default function AdminAuditLogPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [userMap, setUserMap] = useState<Record<string, UserInfo>>({});

  useEffect(() => {
    const fetchLogs = async () => {
      const { data, error } = await supabase
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(1000);

      if (!error && data) {
        setLogs(data as AuditLog[]);

        // Fetch user info for all unique user_ids
        const userIds = [...new Set(data.map((l: any) => l.user_id))];
        if (userIds.length > 0) {
          const { data: profiles } = await supabase
            .from('profiles')
            .select('user_id, first_name, last_name')
            .in('user_id', userIds);

          const map: Record<string, UserInfo> = {};
          if (profiles) {
            profiles.forEach((p: any) => {
              map[p.user_id] = {
                id: p.user_id,
                email: '',
                first_name: p.first_name || '',
                last_name: p.last_name || '',
              };
            });
          }
          setUserMap(map);
        }
      }
      setLoading(false);
    };
    fetchLogs();
  }, []);

  const uniqueActions = useMemo(() => {
    return [...new Set(logs.map(l => l.action))].sort();
  }, [logs]);

  const filtered = useMemo(() => {
    return logs.filter(log => {
      const matchesAction = actionFilter === 'all' || log.action === actionFilter;
      const userName = userMap[log.user_id]
        ? `${userMap[log.user_id].first_name} ${userMap[log.user_id].last_name}`.toLowerCase()
        : '';
      const matchesSearch = !search ||
        log.action.toLowerCase().includes(search.toLowerCase()) ||
        userName.includes(search.toLowerCase()) ||
        log.entity_type?.toLowerCase().includes(search.toLowerCase()) ||
        log.entity_id?.toLowerCase().includes(search.toLowerCase()) ||
        JSON.stringify(log.details).toLowerCase().includes(search.toLowerCase());
      return matchesAction && matchesSearch;
    });
  }, [logs, actionFilter, search, userMap]);

  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  useEffect(() => { setPage(1); }, [search, actionFilter]);

  const getActionBadge = (action: string) => {
    const label = ACTION_LABELS[action] || action;
    const variant = (ACTION_COLORS[action] || 'secondary') as any;
    return <Badge variant={variant}>{label}</Badge>;
  };

  const getUserName = (userId: string) => {
    const u = userMap[userId];
    if (!u) return <span className="text-muted-foreground text-xs font-mono">{userId.slice(0, 8)}…</span>;
    const name = `${u.first_name} ${u.last_name}`.trim();
    return name || <span className="text-muted-foreground text-xs font-mono">{userId.slice(0, 8)}…</span>;
  };

  const formatDetails = (details: Record<string, any>) => {
    if (!details || Object.keys(details).length === 0) return '—';
    return Object.entries(details)
      .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`)
      .join(', ');
  };

  if (loading) {
    return <div className="flex items-center justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Logi aktywności</h1>
        <p className="text-muted-foreground mt-1">Historia działań w systemie ({filtered.length})</p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Szukaj po użytkowniku, akcji, szczegółach..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-10"
              />
            </div>
            <Select value={actionFilter} onValueChange={setActionFilter}>
              <SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Wszystkie akcje</SelectItem>
                {uniqueActions.map(a => (
                  <SelectItem key={a} value={a}>{ACTION_LABELS[a] || a}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" onClick={() => exportAuditLogsToCsv(filtered)}>
              <Download className="h-4 w-4 mr-2" /> Eksport CSV
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {paginated.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
              <ClipboardList className="h-12 w-12 mb-3" />
              <p>Brak logów aktywności</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Użytkownik</TableHead>
                  <TableHead>Akcja</TableHead>
                  <TableHead>IP</TableHead>
                  <TableHead>Obiekt</TableHead>
                  <TableHead>Szczegóły</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginated.map(log => (
                  <TableRow key={log.id}>
                    <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                      {format(new Date(log.created_at), 'dd.MM.yyyy HH:mm', { locale: pl })}
                    </TableCell>
                    <TableCell className="font-medium">{getUserName(log.user_id)}</TableCell>
                    <TableCell>{getActionBadge(log.action)}</TableCell>
                    <TableCell className="text-sm text-muted-foreground font-mono">
                      {log.ip_address || '—'}
                    </TableCell>
                    <TableCell className="text-sm">
                      {log.entity_type ? (
                        <span>{log.entity_type}{log.entity_id ? `: ${log.entity_id.slice(0, 8)}…` : ''}</span>
                      ) : '—'}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground max-w-xs truncate">
                      {formatDetails(log.details)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <TablePagination
            page={page}
            pageSize={pageSize}
            totalItems={filtered.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            pageSizeOptions={[10, 25, 50, 100]}
          />
        </CardContent>
      </Card>
    </div>
  );
}
