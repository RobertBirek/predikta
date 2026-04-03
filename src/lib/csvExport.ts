import type { AdminUser } from './adminUsersApi';

export function exportUsersToCsv(users: AdminUser[]) {
  const headers = ['Email', 'Imię', 'Nazwisko', 'Role', 'Status', 'Grupy', 'Firma', 'Telefon', 'Data rejestracji'];

  const rows = users.map(u => [
    u.email,
    u.profile?.first_name || '',
    u.profile?.last_name || '',
    u.roles.join(', '),
    u.profile?.deleted_at ? 'Usunięty' : (u.profile?.account_status || ''),
    u.groups.map(g => g.name).join(', '),
    u.profile?.company_name || '',
    u.profile?.phone || '',
    new Date(u.created_at).toLocaleDateString('pl-PL'),
  ]);

  const csvContent = [headers, ...rows]
    .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n');

  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `uzytkownicy_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
