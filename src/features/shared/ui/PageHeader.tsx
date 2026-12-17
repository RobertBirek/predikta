import type { ReactNode } from "react";
import AppBreadcrumbs from "@/components/AppBreadcrumbs";

type PageHeaderProps = {
  title: string;
  description?: string;
  actions?: ReactNode;
  showBreadcrumbs?: boolean;
};

export function PageHeader({ title, description, actions, showBreadcrumbs = true }: PageHeaderProps) {
  return (
    <div className="mb-6 space-y-3">
      {showBreadcrumbs && <AppBreadcrumbs />}
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}
