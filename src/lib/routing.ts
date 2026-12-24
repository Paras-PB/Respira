import type { NavTab } from '../types';

/** One URL per tab, implemented with the History API (no router dependency). */
export const TAB_PATHS: Record<NavTab, string> = {
  summary: '/summary',
  tracker: '/tracker',
  vitals: '/vitals',
  checkin: '/checkin',
  trends: '/trends',
  report: '/report',
  profile: '/profile',
};

const PATH_TABS = new Map<string, NavTab>(
  (Object.entries(TAB_PATHS) as Array<[NavTab, string]>).map(([tab, path]) => [path, tab])
);

/** Returns the tab for a pathname, or null for unknown paths (including '/'). */
export function tabFromPath(pathname: string): NavTab | null {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return PATH_TABS.get(normalized) ?? null;
}

export function pathForTab(tab: NavTab): string {
  return TAB_PATHS[tab];
}
