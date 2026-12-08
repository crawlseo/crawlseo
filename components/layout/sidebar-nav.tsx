"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  BellIcon,
  BookmarkIcon,
  BugIcon,
  FileTextIcon,
  GlobeIcon,
  type IconComponent,
  LayoutDashboardIcon,
  LightbulbIcon,
  LinkIcon,
  PageSpeedGaugeIcon,
  RobotIcon,
  SearchIcon,
  SearchRankingIcon,
  SettingsIcon,
} from "@/components/icons";

export type NavItem = {
  href: string;
  label: string;
  icon: IconComponent;
  exact?: boolean;
};

export type NavGroup = {
  label: string;
  items: NavItem[];
};

/**
 * The site navigation: the SEO screens, then research, then Connect. One
 * IconMCP icon per item, none repeated (app/design-system.test.ts).
 */
export function siteNavGroups(siteId: string): NavGroup[] {
  const site = `/sites/${siteId}`;
  return [
    {
      label: "Workspace",
      items: [
        { href: site, label: "Overview", icon: LayoutDashboardIcon, exact: true },
        { href: `${site}/keywords`, label: "Keywords", icon: SearchIcon },
        { href: `${site}/saved-keywords`, label: "Saved keywords", icon: BookmarkIcon },
        { href: `${site}/pages`, label: "Pages", icon: FileTextIcon },
        { href: `${site}/crawl`, label: "Crawl / Audit", icon: BugIcon },
        { href: `${site}/vitals`, label: "Vitals", icon: PageSpeedGaugeIcon },
        { href: `${site}/opportunities`, label: "Opportunities", icon: LightbulbIcon },
        { href: `${site}/alerts`, label: "Alerts", icon: BellIcon },
      ],
    },
    {
      label: "Research",
      items: [
        { href: `${site}/keyword-research`, label: "Keyword research", icon: SearchRankingIcon },
        { href: `${site}/domain-overview`, label: "Domain overview", icon: GlobeIcon },
        { href: `${site}/backlinks`, label: "Backlinks", icon: LinkIcon },
      ],
    },
    {
      label: "Connect",
      items: [
        { href: `${site}/mcp`, label: "AI & MCP", icon: RobotIcon },
        { href: `${site}/settings`, label: "Site settings", icon: SettingsIcon },
      ],
    },
  ];
}

/** The item a path belongs to: its own page and the pages under it. */
export function isActive(item: NavItem, pathname: string): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function SidebarNav({
  sites,
  collapsed = false,
}: {
  sites: { id: string; domain: string }[];
  collapsed?: boolean;
}) {
  const pathname = usePathname();
  const match = pathname.match(/\/sites\/([^/]+)/);
  const activeSiteId =
    match?.[1] && sites.some((s) => s.id === match[1]) ? match[1] : undefined;

  // The home (All sites, or any page outside a site) has no site groups: the
  // workspace switcher above is the way into a site.
  if (!activeSiteId) return null;
  const groups = siteNavGroups(activeSiteId);

  return (
    <nav aria-label="Main" className={cn("flex flex-col gap-5", collapsed && "items-center")}>
      {groups.map((group) => (
        <div key={group.label} className="flex flex-col gap-0.5">
          {!collapsed && (
            <p className="px-2.5 pb-1 text-caption font-medium text-muted-foreground">{group.label}</p>
          )}
          {group.items.map((item) => (
            <SidebarLink
              key={item.href}
              item={item}
              active={isActive(item, pathname)}
              collapsed={collapsed}
            />
          ))}
        </div>
      ))}
    </nav>
  );
}

function SidebarLink({
  item,
  active,
  collapsed,
}: {
  item: NavItem;
  active: boolean;
  collapsed: boolean;
}) {
  const Icon = item.icon;

  // The active item is never coloured: a neutral background and weight only. One IconMCP icon per item, none repeated.
  if (collapsed) {
    return (
      <Link
        href={item.href}
        title={item.label}
        aria-label={item.label}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex size-10 items-center justify-center rounded-md transition-colors",
          active
            ? "bg-surface-active text-text-strong"
            : "text-muted-foreground hover:bg-surface-hover hover:text-text-strong"
        )}
      >
        <Icon />
      </Link>
    );
  }

  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-8 items-center gap-2.5 rounded-md px-2.5 text-body transition-colors",
        active
          ? "bg-surface-active font-medium text-text-strong"
          : "text-text hover:bg-surface-hover hover:text-text-strong"
      )}
    >
      <Icon className={active ? "text-text-strong" : "text-muted-foreground"} />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}
