import { Info, AlertTriangle, AlertOctagon, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useActiveAnnouncements, type ActiveAnnouncement } from '@/hooks/useActiveAnnouncements';

const SEVERITY_STYLES: Record<ActiveAnnouncement['severity'], { wrapper: string; icon: typeof Info }> = {
  info: {
    wrapper: 'border-blue-300/40 bg-blue-50/60 text-blue-900 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-100',
    icon: Info,
  },
  warning: {
    wrapper: 'border-amber-300/40 bg-amber-50/60 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100',
    icon: AlertTriangle,
  },
  critical: {
    wrapper: 'border-red-300/50 bg-red-50/70 text-red-900 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-100',
    icon: AlertOctagon,
  },
};

/**
 * Baner ogłoszeń broadcast — renderowany w UserLayout/AdminLayout nad treścią strony.
 * Pokazuje aktywne, niezamknięte ogłoszenia dla użytkownika; zamknięcie zapamiętywane w DB.
 */
export default function AnnouncementBanner() {
  const { announcements, dismiss } = useActiveAnnouncements();

  if (announcements.length === 0) return null;

  return (
    <div className="mb-4 space-y-2">
      {announcements.map((a) => {
        const style = SEVERITY_STYLES[a.severity];
        const Icon = style.icon;
        return (
          <div key={a.id} className={`flex items-start gap-3 rounded-lg border p-3 text-sm ${style.wrapper}`}>
            <Icon className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{a.title}</p>
              {a.body && <p className="mt-0.5 whitespace-pre-line opacity-90">{a.body}</p>}
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 shrink-0"
              onClick={() => dismiss(a.id)}
              title="Zamknij"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        );
      })}
    </div>
  );
}
