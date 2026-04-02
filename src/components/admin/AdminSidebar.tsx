import { useLocation } from "react-router-dom";
import { NavLink } from "@/components/NavLink";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Users,
  Shield,
  FolderOpen,
  Settings,
  LayoutDashboard,
  Building2,
  Palette,
  UserCog,
  Mail,
  FileText,
  ChevronRight,
} from "lucide-react";

const mainItems = [
  { title: "Panel", url: "/admin", icon: LayoutDashboard },
];

const managementItems = [
  { title: "Użytkownicy", url: "/admin/users", icon: Users },
  { title: "Grupy", url: "/admin/groups", icon: FolderOpen },
  { title: "Role", url: "/admin/roles", icon: Shield },
];

const settingsSubItems = [
  { title: "Firma", url: "/admin/settings/company", icon: Building2 },
  { title: "Branding", url: "/admin/settings/branding", icon: Palette },
  { title: "Autoryzacja", url: "/admin/settings/auth", icon: Shield },
  { title: "Rejestracja", url: "/admin/settings/registration", icon: UserCog },
  { title: "SMTP", url: "/admin/settings/smtp", icon: Mail },
  { title: "Szablony email", url: "/admin/settings/email-templates", icon: FileText },
];

function NavGroup({ label, items }: { label: string; items: typeof mainItems }) {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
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
                  item.url === "/admin"
                    ? location.pathname === "/admin"
                    : location.pathname.startsWith(item.url)
                }
              >
                <NavLink
                  to={item.url}
                  end={item.url === "/admin"}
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

function SettingsNavGroup() {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const location = useLocation();
  const isSettingsActive = location.pathname.startsWith("/admin/settings");

  return (
    <SidebarGroup>
      <SidebarGroupLabel>Konfiguracja</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          <Collapsible defaultOpen={isSettingsActive} className="group/collapsible">
            <SidebarMenuItem>
              <CollapsibleTrigger asChild>
                <SidebarMenuButton
                  isActive={isSettingsActive}
                  className="hover:bg-muted/50"
                >
                  <Settings className="mr-2 h-4 w-4" />
                  {!collapsed && (
                    <>
                      <span className="flex-1">Ustawienia</span>
                      <ChevronRight className="h-4 w-4 transition-transform group-data-[state=open]/collapsible:rotate-90" />
                    </>
                  )}
                </SidebarMenuButton>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <SidebarMenuSub>
                  {settingsSubItems.map((item) => (
                    <SidebarMenuSubItem key={item.url}>
                      <SidebarMenuSubButton
                        asChild
                        isActive={location.pathname === item.url}
                      >
                        <NavLink
                          to={item.url}
                          className="hover:bg-muted/50"
                          activeClassName="bg-muted text-primary font-medium"
                        >
                          <item.icon className="mr-2 h-3.5 w-3.5" />
                          <span>{item.title}</span>
                        </NavLink>
                      </SidebarMenuSubButton>
                    </SidebarMenuSubItem>
                  ))}
                </SidebarMenuSub>
              </CollapsibleContent>
            </SidebarMenuItem>
          </Collapsible>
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
        <SettingsNavGroup />
      </SidebarContent>
    </Sidebar>
  );
}
