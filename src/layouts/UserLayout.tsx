import { Outlet, useNavigate } from "react-router-dom";
import GlobalSearch from "@/components/GlobalSearch";
import { useAuth } from "@/contexts/AuthContext";
import { useProfile } from "@/hooks/useProfile";
import ThemeSwitcher from "@/components/ThemeSwitcher";
import UserSidebar from "@/components/user/UserSidebar";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { User, LogOut, Shield } from "lucide-react";
import NotificationBell from "@/components/NotificationBell";
import AnnouncementBanner from "@/components/AnnouncementBanner";
import AdBanner from "@/components/AdBanner";
import SiteLinks from "@/components/SiteLinks";
import { PermissionGate } from "@/features/shared/auth/PermissionGate";
import { useThemeSync } from "@/hooks/useThemeSync";
import { getTransformedStorageUrlFromPublicUrl } from "@/lib/storageImageUrl";

export default function UserLayout() {
  const { user, signOut } = useAuth();
  const { profile } = useProfile();
  const navigate = useNavigate();
  useThemeSync();

  const initials = profile
    ? `${profile.first_name?.[0] || ""}${profile.last_name?.[0] || ""}`.toUpperCase() || "U"
    : "U";
  const avatarUrl = getTransformedStorageUrlFromPublicUrl(profile?.avatar_url, {
    width: 64,
    height: 64,
    resize: "cover",
    quality: 85,
  });

  return (
    <SidebarProvider>
      <UserSidebar />
      <div className="flex min-w-0 flex-col flex-1 min-h-screen">
        <header className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur">
          <div className="flex h-14 items-center justify-between px-4">
            <SidebarTrigger />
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
                  <DropdownMenuItem onClick={() => navigate("/profile")}>
                    <User className="mr-2 h-4 w-4" /> Profil
                  </DropdownMenuItem>
                  <PermissionGate requireAdmin>
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => navigate("/admin")}>
                        <Shield className="mr-2 h-4 w-4" /> Strefa Admina
                      </DropdownMenuItem>
                    </>
                  </PermissionGate>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => signOut()}>
                    <LogOut className="mr-2 h-4 w-4" /> Wyloguj się
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </header>
        <main className="flex-1 p-4 md:p-6">
          <AnnouncementBanner />
          <Outlet />
          <AdBanner code="user_bottom" />
          <SiteLinks />
        </main>
        <GlobalSearch />
      </div>
    </SidebarProvider>
  );
}
