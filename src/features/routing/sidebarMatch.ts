import { matchPath } from "react-router-dom";

// A section's dashboard is a separate destination, not a parent menu item.
export function isSidebarIndex(path: string) {
  return ["/dashboard", "/draws", "/admin", "/admin/draws"].includes(path);
}

export function isSidebarRouteActive(path: string, pathname: string) {
  return matchPath({ path, end: isSidebarIndex(path) }, pathname) !== null;
}
