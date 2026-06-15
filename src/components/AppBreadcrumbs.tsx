import { Link, useLocation } from 'react-router-dom';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { getRouteMeta, APP_ROUTES } from '@/features/routing/route-config';

const KNOWN_BREADCRUMB_ROOTS: Record<string, string> = {
  admin: '/admin',
  user: '/dashboard',
};

function getRouteMetaByBreadcrumbs(
  breadcrumbs: string[],
  section: 'admin' | 'user',
) {
  return APP_ROUTES.find(
    (r) =>
      r.section === section &&
      r.breadcrumbs &&
      r.breadcrumbs.length === breadcrumbs.length &&
      r.breadcrumbs.every((b, i) => b === breadcrumbs[i]),
  );
}

export default function AppBreadcrumbs() {
  const location = useLocation();
  const routeMeta = getRouteMeta(location.pathname);
  const crumbs = routeMeta?.breadcrumbs ?? [];

  if (crumbs.length <= 1) return null;

  const crumbsWithHref = crumbs.map((crumb, index) => {
    const isLast = index === crumbs.length - 1;
    const isFirst = index === 0;
    let href: string | undefined;
    if (isFirst) {
      href = routeMeta?.section === 'admin'
        ? KNOWN_BREADCRUMB_ROOTS.admin
        : KNOWN_BREADCRUMB_ROOTS.user;
    } else if (!isLast) {
      const prefix = crumbs.slice(0, index + 1);
      const route = getRouteMetaByBreadcrumbs(prefix, routeMeta?.section ?? 'admin');
      href = route?.path;
    }
    return { crumb, isLast, href };
  });

  return (
    <Breadcrumb className="mb-4">
      <BreadcrumbList>
        {crumbsWithHref.map(({ crumb, isLast, href }, index) => (
          <BreadcrumbItem key={`${crumb}-${index}`}>
            {index > 0 && <BreadcrumbSeparator />}
            {isLast ? (
              <BreadcrumbPage>{crumb}</BreadcrumbPage>
            ) : (
              <BreadcrumbLink asChild>
                <Link to={href ?? '/'}>{crumb}</Link>
              </BreadcrumbLink>
            )}
          </BreadcrumbItem>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
