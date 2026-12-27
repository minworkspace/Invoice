"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

const icons = {
  dashboard: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  customers: "M4 21v-2a4 4 0 0 1 4-4h2a4 4 0 0 1 4 4v2 M13 4a4 4 0 0 1 0 8 M20 21v-2a4 4 0 0 0-4-4 M9 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
  quotation: "M5 3h10l4 4v14H5z M15 3v5h4 M8 12h8 M8 16h5",
  invoice: "M5 3h14v18H5z M8 7h8 M8 11h3 M13 11h3 M8 15h3 M13 15h3",
  receipt: "M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8 M8 12h8 M8 16h4",
  settings: "M4 6h16 M4 12h16 M4 18h16 M8 4v4 M16 10v4 M10 16v4",
  companies: "M3 21h18 M5 21V8h6v13 M11 21V3h8v18 M14 7h2 M14 11h2 M14 15h2 M7 12h2 M7 16h2",
  activity: "M3 12h4l3-7 4 14 3-7h4",
  menu: "M4 6h16 M4 12h16 M4 18h16",
  close: "m6 6 12 12 M18 6 6 18",
  expand: "M3 5h18v14H3z M8 5v14 M12 9l3 3-3 3",
  collapse: "M3 5h18v14H3z M8 5v14 M15 9l-3 3 3 3"
};

type IconName = keyof typeof icons;
export type WorkspaceLink = readonly [label: string, href: string, icon: IconName];

function Icon({ name }: { name: IconName }) {
  return (
    <svg aria-hidden="true" className="h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6">
      <path d={icons[name]} />
    </svg>
  );
}

const toggleStyle = "btn btn-secondary h-11 w-11 shrink-0 px-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

export function WorkspaceNavigation({ children, account, title, links, desktopExpanded, tabletExpanded }: {
  children: ReactNode;
  account: ReactNode;
  title: string;
  links: WorkspaceLink[];
  desktopExpanded: boolean;
  tabletExpanded: boolean;
}) {
  const [desktop, setDesktop] = useState(desktopExpanded);
  const [tablet, setTablet] = useState(tabletExpanded);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = usePathname();
  const lastPathname = useRef(pathname);
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const desktopButton = useRef<HTMLButtonElement>(null);
  const tabletButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const sidebar = window.matchMedia("(min-width: 768px)");
    const closeOnResize = () => {
      if (sidebar.matches) dialog.current?.close();
    };
    sidebar.addEventListener("change", closeOnResize);
    return () => sidebar.removeEventListener("change", closeOnResize);
  }, []);

  useEffect(() => {
    if (lastPathname.current !== pathname) {
      lastPathname.current = pathname;
      dialog.current?.close();
    }
  }, [pathname]);

  function toggleSidebar(size: "tablet" | "desktop") {
    const expanded = size === "tablet" ? !tablet : !desktop;
    (size === "tablet" ? setTablet : setDesktop)(expanded);
    document.cookie = `nav-${size}=${expanded ? "expanded" : "compact"}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }

  function navigation(drawer = false) {
    return (
      <nav aria-label="Main navigation" className="space-y-1 p-2">
        {links.map(([label, href, icon]) => {
          const exact = pathname === href;
          const active = exact || (href !== "/admin" && pathname.startsWith(`${href}/`));
          return (
            <Link
              aria-current={exact ? "page" : active ? "location" : undefined}
              aria-label={label}
              className={`workspace-link flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand ${active ? "bg-brand/10 text-brand" : "text-muted hover:bg-paper hover:text-ink"}`}
              href={href}
              key={href}
              onNavigate={drawer ? () => dialog.current?.close() : undefined}
              title={label}
            >
              <Icon name={icon} />
              <span className="workspace-link-label min-w-0 [overflow-wrap:anywhere]">{label}</span>
            </Link>
          );
        })}
      </nav>
    );
  }

  function sidebarButton(size: "tablet" | "desktop", expanded: boolean) {
    const label = expanded ? "Collapse navigation" : "Expand navigation";
    return (
      <button
        aria-controls={`${id}-sidebar`}
        aria-expanded={expanded}
        aria-label={label}
        className={`${toggleStyle} workspace-${size}-toggle`}
        onClick={() => toggleSidebar(size)}
        ref={size === "tablet" ? tabletButton : desktopButton}
        title={label}
        type="button"
      >
        <Icon name={expanded ? "collapse" : "expand"} />
      </button>
    );
  }

  return (
    <div className="workspace-shell min-h-screen bg-paper" data-desktop-expanded={desktop} data-tablet-expanded={tablet}>
      <aside className="workspace-sidebar border-r border-line bg-white" id={`${id}-sidebar`}>
        {navigation()}
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-line bg-white px-3 sm:gap-3 sm:px-4 lg:px-5">
          <button
            aria-controls={`${id}-drawer`}
            aria-expanded={drawerOpen}
            aria-label="Open navigation"
            className={`${toggleStyle} md:hidden`}
            onClick={() => {
              const drawer = dialog.current;
              if (!drawer || drawer.open) return;
              drawer.showModal();
              setDrawerOpen(true);
              closeButton.current?.focus();
            }}
            ref={menuButton}
            type="button"
          >
            <Icon name="menu" />
          </button>
          {sidebarButton("tablet", tablet)}
          {sidebarButton("desktop", desktop)}
          <h1 className="min-w-0 flex-1 truncate text-base font-bold" title={title}>{title}</h1>
          <div className="flex shrink-0 items-center gap-3">{account}</div>
        </header>
        <main className="mx-auto min-w-0 max-w-[1720px] px-3 py-6 sm:px-4 lg:px-5">{children}</main>
      </div>
      <dialog
        aria-labelledby={`${id}-drawer-title`}
        className="workspace-drawer border-r border-line bg-white text-ink"
        id={`${id}-drawer`}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        onClose={() => {
          if (dialog.current?.open) return;
          setDrawerOpen(false);
          const visibleToggle = [menuButton.current, tabletButton.current, desktopButton.current]
            .find((button) => button?.getClientRects().length);
          visibleToggle?.focus();
        }}
        ref={dialog}
      >
        <div className="min-h-full">
          <div className="flex h-16 items-center justify-between gap-3 border-b border-line px-3">
            <h2 className="min-w-0 truncate font-bold" id={`${id}-drawer-title`} title={title}>{title}</h2>
            <button aria-label="Close navigation" className={toggleStyle} onClick={() => dialog.current?.close()} ref={closeButton} type="button">
              <Icon name="close" />
            </button>
          </div>
          {navigation(true)}
        </div>
      </dialog>
    </div>
  );
}
