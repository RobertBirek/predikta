import type { ReactNode } from "react";
import { EmptyArt } from "@/components/brand/illustrations";

type EmptyStateProps = {
  title: string;
  description?: string;
  action?: ReactNode;
  /** Opcjonalna ikona kontekstu — renderowana jako badge wewnątrz ilustracji. */
  icon?: ReactNode;
};

export function EmptyState({ title, description, action, icon }: EmptyStateProps) {
  return (
    <div className="rounded-lg border border-dashed p-8 text-center">
      <div className="mb-3 flex justify-center">
        <EmptyArt badge={icon} />
      </div>
      <p className="font-medium">{title}</p>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
