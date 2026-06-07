import { PublicLegalLinks } from '@/components/PublicLegalLinks';
import { useBrandingLogo } from '@/hooks/useBrandingLogo';

type SidebarAppFooterProps = {
  collapsed: boolean;
};

const APP_VERSION = import.meta.env.VITE_APP_VERSION ?? '0.0.0';

export function SidebarAppFooter({ collapsed }: SidebarAppFooterProps) {
  const { appName } = useBrandingLogo();

  if (collapsed) {
    return (
      <div className="flex justify-center border-t px-2 py-3 text-[10px] font-medium text-sidebar-foreground/60">
        v{APP_VERSION}
      </div>
    );
  }

  return (
    <div className="space-y-2 border-t px-3 py-3">
      <div className="min-w-0">
        <div className="truncate text-xs font-medium text-sidebar-foreground">{appName}</div>
        <div className="text-[11px] text-sidebar-foreground/60">v{APP_VERSION}</div>
      </div>
      <PublicLegalLinks
        placement="frontpage"
        className="flex flex-col items-start gap-1 text-[11px] leading-4 text-sidebar-foreground/70"
      />
    </div>
  );
}
