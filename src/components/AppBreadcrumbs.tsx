import { Fragment } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { getAppSectionDefinition, getRouteMeta, APP_ROUTES, type AppSection } from "@/features/routing/route-config";

function getRouteMetaByBreadcrumbs(breadcrumbs: string[], section: AppSection) {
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
      href = routeMeta?.section ? getAppSectionDefinition(routeMeta.section).rootPath : "/";
    } else if (!isLast) {
      const prefix = crumbs.slice(0, index + 1);
      const route = getRouteMetaByBreadcrumbs(prefix, routeMeta?.section ?? "admin");
      href = route?.path;
    }
    return { crumb, isLast, href };
  });

  return (
    <Breadcrumb className="mb-4">
      <BreadcrumbList>
        {crumbsWithHref.map(({ crumb, isLast, href }, index) => (
          <Fragment key={`${crumb}-${index}`}>
            {index > 0 && <BreadcrumbSeparator />}
            <BreadcrumbItem>
              {isLast ? (
                <BreadcrumbPage>{crumb}</BreadcrumbPage>
              ) : (
                <BreadcrumbLink asChild>
                  <Link to={href ?? "/"}>{crumb}</Link>
                </BreadcrumbLink>
              )}
            </BreadcrumbItem>
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
