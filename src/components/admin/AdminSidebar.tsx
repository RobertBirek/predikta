import { useLocation } from 'react-router-dom';
import { NavLink } from '@/components/NavLink';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';
import { Users, Shield, FolderOpen, Settings, LayoutDashboard } from 'lucide-react';

const mainItems = [
  { title: 'Panel', url: '/admin', icon: LayoutDashboard },
];

const managementItems = [
  { title: 'Użytkownicy', url: '/admin/users', icon: Users },
  { title: 'Grupy', url: '/admin/groups', icon: FolderOpen },
  { title: 'Role', url: '/admin/roles', icon: Shield },
];

const configItems = [
  { title: 'Ustawienia', url: '/admin/settings', icon: Settings },
];

function NavGroup({ label, items }: { label: string; items: typeof mainItems }) {
  const { state } = useSidebar();
  const collapsed = state === 'collapsed';
  const location = useLocation();

  return (
    <SidebarGroup>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => (
            <SidebarMenuItem key={item.url}>
              <SidebarMenuButton
                asChild
                isActive={
                  item.url === '/admin'
                    ? location.pathname === '/admin'
                    : location.pathname.startsWith(item.url)
                }
              >
                <NavLink
                  to={item.url}
                  end={item.url === '/admin'}
                  className="hover:bg-muted/50"
                  activeClassName="bg-muted text-primary font-medium"
                >
                  <item.icon className="mr-2 h-4 w-4" />
                  {!collapsed && <span>{item.title}</span>}
                </NavLink>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

export default function AdminSidebar() {
  return (
    <Sidebar collapsible="icon">
      <SidebarContent>
        <NavGroup label="Przegląd" items={mainItems} />
        <NavGroup label="Zarządzanie" items={managementItems} />
        <NavGroup label="Konfiguracja" items={configItems} />
      </SidebarContent>
    </Sidebar>
  );
}
