import { useMemo } from "react";
import { ExternalLink, FileText, BarChart3, Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNavigate, useLocation } from "react-router-dom";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useUserRole } from "@/hooks/useUserRole";
import { usePermissions } from "@/hooks/usePermissions";
import { useSystemModules } from "@/hooks/useSystemModules";
import { getVisibleAdminRoutes } from "@/features/routing/navigation-visibility";

const QUICK_LINK_PATHS = ["/admin/landing", "/admin/blog", "/admin/section-analytics"];

export default function QuickActionsToolbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { roles, isAdmin, isSuperAdmin } = useUserRole();
  const { permissions, rolePermissions } = usePermissions();
  const { moduleState } = useSystemModules();

  const visibleLinks = useMemo(() => {
    const visiblePaths = new Set(
      getVisibleAdminRoutes({
        isAdmin,
        isSuperAdmin,
        permissions,
        rolePermissions,
        roles,
        moduleState,
      }).map((r) => r.path),
    );
    return QUICK_LINK_PATHS.filter((p) => visiblePaths.has(p));
  }, [isAdmin, isSuperAdmin, permissions, rolePermissions, roles, moduleState]);

  const isOnWww =
    location.pathname.startsWith("/admin/landing") ||
    location.pathname.startsWith("/admin/blog") ||
    location.pathname.startsWith("/admin/menu") ||
    location.pathname.startsWith("/admin/newsletter") ||
    location.pathname.startsWith("/admin/reviews") ||
    location.pathname.startsWith("/admin/section-templates") ||
    location.pathname.startsWith("/admin/export-import") ||
    location.pathname.startsWith("/admin/redirects") ||
    location.pathname.startsWith("/admin/error-pages") ||
    location.pathname.startsWith("/admin/announcement-bar") ||
    location.pathname.startsWith("/admin/custom-forms") ||
    location.pathname.startsWith("/admin/section-analytics") ||
    location.pathname.startsWith("/admin/tools");

  if (!isOnWww) return null;

  return (
    <div
      role="navigation"
      aria-label="Skróty administracyjne"
      className="flex justify-end gap-2 px-4 pb-4 md:fixed md:bottom-4 md:right-4 md:z-50 md:flex-col md:p-0"
    >
      <TooltipProvider>
        {visibleLinks.map((path) => {
          const icons: Record<string, typeof Globe> = {
            "/admin/landing": Globe,
            "/admin/blog": FileText,
            "/admin/section-analytics": BarChart3,
          };
          const labels: Record<string, string> = {
            "/admin/landing": "Builder strony",
            "/admin/blog": "Blog",
            "/admin/section-analytics": "Analityka sekcji",
          };
          const Icon = icons[path] || ExternalLink;
          return (
            <Tooltip key={path}>
              <TooltipTrigger asChild>
                <Button
                  size="icon"
                  aria-label={labels[path] || path}
                  aria-current={location.pathname === path ? "page" : undefined}
                  className="h-10 w-10 rounded-full shadow-lg"
                  variant={location.pathname === path ? "default" : "secondary"}
                  onClick={() => navigate(path)}
                >
                  <Icon className="h-5 w-5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="left">{labels[path] || path}</TooltipContent>
            </Tooltip>
          );
        })}
      </TooltipProvider>
    </div>
  );
}
