import { WandSparkles, Plus, ExternalLink, FileText, BarChart3, Globe } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useNavigate, useLocation } from 'react-router-dom';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

const QUICK_LINKS = [
  { path: '/admin/landing', label: 'Builder strony', icon: Globe },
  { path: '/admin/blog', label: 'Blog', icon: FileText },
  { path: '/admin/section-analytics', label: 'Analityka sekcji', icon: BarChart3 },
];

export default function QuickActionsToolbar() {
  const navigate = useNavigate();
  const location = useLocation();

  const isOnWww = location.pathname.startsWith('/admin/landing') ||
    location.pathname.startsWith('/admin/blog') ||
    location.pathname.startsWith('/admin/menu') ||
    location.pathname.startsWith('/admin/newsletter') ||
    location.pathname.startsWith('/admin/reviews') ||
    location.pathname.startsWith('/admin/section-templates') ||
    location.pathname.startsWith('/admin/export-import') ||
    location.pathname.startsWith('/admin/redirects') ||
    location.pathname.startsWith('/admin/error-pages') ||
    location.pathname.startsWith('/admin/announcement-bar') ||
    location.pathname.startsWith('/admin/custom-forms') ||
    location.pathname.startsWith('/admin/section-analytics') ||
    location.pathname.startsWith('/admin/tools');

  if (!isOnWww) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
      <TooltipProvider>
        {QUICK_LINKS.map((link) => (
          <Tooltip key={link.path}>
            <TooltipTrigger asChild>
              <Button
                size="icon"
                className="h-10 w-10 rounded-full shadow-lg"
                variant={location.pathname === link.path ? 'default' : 'secondary'}
                onClick={() => navigate(link.path)}
              >
                <link.icon className="h-5 w-5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="left">{link.label}</TooltipContent>
          </Tooltip>
        ))}
      </TooltipProvider>
    </div>
  );
}
