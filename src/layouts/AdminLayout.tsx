import { Outlet, useNavigate } from "react-router-dom";
import GlobalSearch from "@/components/GlobalSearch";
import QuickActionsToolbar from "@/components/QuickActionsToolbar";
import { useAuth } from "@/contexts/AuthContext";
import { useProfile } from "@/hooks/useProfile";
import ThemeSwitcher from "@/components/ThemeSwitcher";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import AdminSidebar from "@/components/admin/AdminSidebar";
import { useThemeSync } from "@/hooks/useThemeSync";
import { getTransformedStorageUrlFromPublicUrl } from "@/lib/storageImageUrl";
import NotificationBell from "@/components/NotificationBell";
import AnnouncementBanner from "@/components/AnnouncementBanner";
import { Button } from "@/components/ui/button";
import { User, LogOut, LayoutDashboard, Search } from "lucide-react";

export default function AdminLayout() {
  const { user, signOut } = useAuth();
  const { profile } = useProfile();
  const navigate = useNavigate();
  useThemeSync();

  const initials = profile
    ? `${profile.first_name?.[0] || ""}${profile.last_name?.[0] || ""}`.toUpperCase() || "A"
    : "A";
  const avatarUrl = getTransformedStorageUrlFromPublicUrl(profile?.avatar_url, {
    width: 64,
    height: 64,
    resize: "cover",
    quality: 85,
  });

  const openSearch = () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { metaKey: true, key: "k", bubbles: true }));
  };

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full">
        <AdminSidebar />
        <div className="min-w-0 flex-1 flex flex-col">
          <header className="sticky top-0 z-50 h-14 border-b bg-background/95 backdrop-blur flex items-center justify-between px-4">
            <div className="flex items-center gap-2">
              <SidebarTrigger />
              <Button
                variant="ghost"
                size="sm"
                onClick={openSearch}
                className="hidden md:inline-flex items-center gap-2 text-muted-foreground h-8 rounded-md border border-input bg-background px-3 text-xs font-normal shadow-sm hover:bg-accent hover:text-accent-foreground"
              >
                <Search className="h-3.5 w-3.5" />
                <span>Szukaj...</span>
                <kbd className="pointer-events-none ml-auto inline-flex h-5 select-none items-center gap-1 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground">
                  <span className="text-[9px]">⌘</span>K
                </kbd>
              </Button>
            </div>
            <div className="flex items-center gap-2">
              <NotificationBell />
              <ThemeSwitcher />
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label="Menu konta"
                  className="flex items-center gap-2 rounded-full outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Avatar className="h-8 w-8">
                    <AvatarImage src={avatarUrl || undefined} alt="Avatar" />
                    <AvatarFallback className="text-xs">{initials}</AvatarFallback>
                  </Avatar>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <div className="px-2 py-1.5">
                    <p className="text-sm font-medium">
                      {profile?.first_name} {profile?.last_name}
                    </p>
                    <p className="text-xs text-muted-foreground">{user?.email}</p>
                  </div>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => navigate("/admin/profile")}>
                    <User className="mr-2 h-4 w-4" /> Profil admina
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => navigate("/dashboard")}>
                    <LayoutDashboard className="mr-2 h-4 w-4" /> Strefa użytkownika
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => signOut()}>
                    <LogOut className="mr-2 h-4 w-4" /> Wyloguj się
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>
          <main className="flex-1 p-4 md:p-6">
            <AnnouncementBanner />
            <Outlet />
            <SiteLinks />
          </main>
          <GlobalSearch />
          <QuickActionsToolbar />
        </div>
      </div>
    </SidebarProvider>
  );
}
import SiteLinks from "@/components/SiteLinks";
