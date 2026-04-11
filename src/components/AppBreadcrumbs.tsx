import { Link, useLocation } from 'react-router-dom';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { getRouteMeta } from '@/features/routing/route-config';

export default function AppBreadcrumbs() {
  const location = useLocation();
  const routeMeta = getRouteMeta(location.pathname);
  const crumbs = routeMeta?.breadcrumbs ?? [];

  if (crumbs.length <= 1) return null;

  return (
    <Breadcrumb className="mb-4">
      <BreadcrumbList>
        {crumbs.map((crumb, index) => {
          const isLast = index === crumbs.length - 1;
          const href = index === 0 && routeMeta?.section === 'admin' ? '/admin' : '/dashboard';

          return (
            <BreadcrumbItem key={`${crumb}-${index}`}>
              {index > 0 && <BreadcrumbSeparator />}
              {isLast ? (
                <BreadcrumbPage>{crumb}</BreadcrumbPage>
              ) : (
                <BreadcrumbLink asChild>
                  <Link to={href}>{crumb}</Link>
                </BreadcrumbLink>
              )}
            </BreadcrumbItem>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
