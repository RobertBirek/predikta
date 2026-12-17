import type { ReactNode } from "react";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";

type LoginMethodCardProps = {
  icon: ReactNode;
  name: string;
  description: string;
  enabled: boolean;
  onToggle?: () => void;
  toggleDisabled?: boolean;
  comingSoon?: boolean;
  typeLabel?: string;
  children?: ReactNode;
};

export function LoginMethodCard({
  icon,
  name,
  description,
  enabled,
  onToggle,
  toggleDisabled = false,
  comingSoon = false,
  typeLabel,
  children,
}: LoginMethodCardProps) {
  return (
    <div className="rounded-md border">
      <div className="flex items-start justify-between gap-3 p-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
            {icon}
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">{name}</span>
              {typeLabel && (
                <Badge variant="secondary" className="text-xs">
                  {typeLabel}
                </Badge>
              )}
              {comingSoon ? (
                <Badge variant="outline" className="text-xs">
                  Wkrótce
                </Badge>
              ) : enabled ? (
                <Badge className="text-xs">Aktywna</Badge>
              ) : (
                <Badge variant="secondary" className="text-xs">
                  Wyłączona
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">{description}</p>
          </div>
        </div>
        <Switch
          aria-label={name}
          checked={enabled}
          onCheckedChange={onToggle}
          disabled={toggleDisabled || comingSoon || !onToggle}
        />
      </div>
      {children && <div className="border-t bg-muted/30 px-3 pb-3 pt-2 space-y-2">{children}</div>}
    </div>
  );
}
