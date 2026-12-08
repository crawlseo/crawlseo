"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { formatDay } from "@/lib/format";
import { Logo } from "@/components/brand/logo";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { CloudPromo } from "@/components/layout/cloud-promo";
import { SiteSwitcher } from "@/components/sites/site-switcher";
import { ALL_SITES_HREF } from "@/lib/site-routes";
import { UserMenu } from "@/components/layout/user-menu";
import type { AvailableUpdate } from "@/lib/update-check";
import { CloseIcon, CollapseLeftPanelIcon, ExpandLeftPanelIcon, MenuIcon } from "@/components/icons";

export type ShellSite = { id: string; domain: string; dataThrough: string | null };

type AppShellProps = {
  email?: string | null;
  name?: string | null;
  image?: string | null;
  /** package.json version, shown under the user button. */
  version: string;
  /** A newer GitHub release, from the daily update check. */
  update?: AvailableUpdate | null;
  children: React.ReactNode;
  sites: ShellSite[];
  showCloudPromo: boolean;
};

const COLLAPSED_KEY = "crawlseo-sidebar-collapsed";

function subscribeCollapsed(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(COLLAPSED_KEY, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(COLLAPSED_KEY, onChange);
  };
}

function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "true";
  } catch {
    return false;
  }
}

export function AppShell({ email, name, image, version, update, children, sites, showCloudPromo }: AppShellProps) {
  const pathname = usePathname();

  // The mobile drawer is open only on the path it was opened on, so a route change closes it.
  const [openOnPath, setOpenOnPath] = useState<string | null>(null);
  const mobileOpen = openOnPath === pathname;
  const setMobileOpen = (open: boolean) => setOpenOnPath(open ? pathname : null);
  const openMenuRef = useRef<HTMLButtonElement>(null);
  const closeMenuRef = useRef<HTMLButtonElement>(null);

  // Closing with Close, Esc or the overlay returns focus to Open menu.
  function closeMenu() {
    setOpenOnPath(null);
    openMenuRef.current?.focus();
  }

  // While the drawer is open: focus starts on Close, and Esc closes it.
  useEffect(() => {
    if (!mobileOpen) return;
    closeMenuRef.current?.focus();
    function onKeyDown(e: KeyboardEvent) {
      // A menu open inside the drawer (site switcher, user menu) handles its own Esc first.
      if (e.key !== "Escape" || e.defaultPrevented) return;
      setOpenOnPath(null);
      openMenuRef.current?.focus();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  // Collapsed sidebar, remembered in localStorage (expanded on the server and when storage is blocked).
  const collapsed = useSyncExternalStore(subscribeCollapsed, readCollapsed, () => false);

  function toggleCollapsed() {
    try {
      localStorage.setItem(COLLAPSED_KEY, String(!collapsed));
    } catch {
      // Storage blocked: the toggle cannot be remembered.
    }
    window.dispatchEvent(new Event(COLLAPSED_KEY));
  }

  // Status block: the open site's latest GSC day, or the latest across all sites.
  const activeId = pathname.match(/\/sites\/([^/]+)/)?.[1];
  const activeSite = sites.find((s) => s.id === activeId);
  const dataThrough = activeSite
    ? activeSite.dataThrough
    : sites.reduce<string | null>(
        (max, s) => (s.dataThrough && (!max || s.dataThrough > max) ? s.dataThrough : max),
        null
      );

  const sidebarContent = (
    <div className={cn("flex min-h-full flex-col gap-5 py-5", collapsed ? "px-2" : "px-3")}>
      <div className="flex flex-col gap-3.5">
        <div className={cn("flex items-center", collapsed ? "flex-col gap-3" : "justify-between")}>
          <Link
            href={ALL_SITES_HREF}
            aria-label="crawlseo"
            className={cn("flex h-8 items-center text-text-strong", !collapsed && "px-2.5")}
          >
            <Logo variant={collapsed ? "mark" : "lockup"} decorative className="h-[22px]" />
          </Link>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-hover hover:text-text-strong md:flex"
          >
            {collapsed ? (
              <ExpandLeftPanelIcon aria-hidden />
            ) : (
              <CollapseLeftPanelIcon aria-hidden />
            )}
          </button>
        </div>
        <SiteSwitcher sites={sites} collapsed={collapsed} />
      </div>

      <SidebarNav sites={sites} collapsed={collapsed} />

      <div className="mt-auto flex flex-col gap-3">
        {showCloudPromo && !collapsed && <CloudPromo />}

        {!collapsed && (
          <div className="flex flex-col gap-1 border-t border-border px-2.5 pt-3 text-meta text-muted-foreground">
            <span className="mono-label">
              {dataThrough ? `GSC data through ${formatDay(dataThrough)}` : "No GSC data yet"}
            </span>
            <span className="mono-label">Search data lags 3 days</span>
          </div>
        )}

        <UserMenu name={name} email={email} image={image} version={version} update={update} collapsed={collapsed} />
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background">
      {/* First Tab stop on every page: jumps past the sidebar to the page content. */}
      <a
        href="#main"
        className="sr-only rounded-md border border-line-strong bg-surface-panel px-3 py-2 text-body font-medium text-text-strong no-underline shadow-[var(--shadow-3)] focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60]"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside
        aria-label="Sidebar"
        className={cn(
          "sticky top-0 z-20 hidden h-screen shrink-0 overflow-y-auto border-r border-sidebar-border bg-sidebar transition-[width] duration-200 md:block",
          collapsed ? "w-16" : "w-[232px]"
        )}
      >
        {sidebarContent}
      </aside>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-text-strong/40 md:hidden"
          onClick={closeMenu}
        />
      )}

      {/* Mobile drawer */}
      <aside
        id="mobile-menu"
        aria-label="Menu"
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col overflow-y-auto border-r border-sidebar-border bg-sidebar transition-transform duration-200 md:hidden",
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        )}
        inert={!mobileOpen}
      >
        <div className="flex items-center justify-end px-3 pt-3">
          <button
            ref={closeMenuRef}
            type="button"
            onClick={closeMenu}
            aria-label="Close menu"
            className="flex size-11 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-text-strong"
          >
            <CloseIcon aria-hidden />
          </button>
        </div>
        <div className="flex-1">{sidebarContent}</div>
      </aside>

      {/* Main content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-surface-sidebar px-3 md:hidden">
          <Link
            href={ALL_SITES_HREF}
            aria-label="crawlseo"
            className="flex h-11 items-center px-2 text-text-strong"
          >
            <Logo decorative className="h-[22px]" />
          </Link>
          <button
            ref={openMenuRef}
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
            aria-expanded={mobileOpen}
            aria-controls="mobile-menu"
            className="flex size-11 items-center justify-center rounded-md text-text-strong hover:bg-surface-hover"
          >
            <MenuIcon aria-hidden />
          </button>
        </header>

        {/* One page layout: a centred column of --container-page on the tinted app background. */}
        <main id="main" tabIndex={-1} className="w-full flex-1 px-5 py-6 focus:outline-none md:px-10 md:py-8">
          <div className="mx-auto w-full max-w-page">{children}</div>
        </main>
      </div>
    </div>
  );
}
