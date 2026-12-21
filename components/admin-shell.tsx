"use client";

import {
  Activity,
  ArrowUpRight,
  Bell,
  Building2,
  ChevronRight,
  LayoutDashboard,
  Mail,
  MessageCircle,
  Menu,
  BookOpen,
  Search,
  Shield,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { signOut } from "next-auth/react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import styles from "./admin-shell.module.css";
import {
  getAdminRoleLabel,
  hasAdminPermission,
  type AdminPermission,
  type AdminRole,
} from "@/lib/admin-permissions";
import { AdminRoleProvider } from "@/components/admin-role-context";

const navigation = [
  { label: "Overview", href: "/admin", icon: LayoutDashboard, permission: "dashboard.view" },
  { label: "Customers", href: "/admin/customers", icon: Users, permission: "customers.view" },
  { label: "Accounts", href: "/admin/accounts", icon: Building2, permission: "accounts.view" },
  { label: "Ledger", href: "/admin/ledger", icon: BookOpen, permission: "ledger.view" },
  { label: "Audit log", href: "/admin/audit", icon: Activity, permission: "audit_logs.view" },
  { label: "Notify users", href: "/admin/notifications", icon: Bell, permission: "customers.notify" },
  { label: "Support chat", href: "/admin/support", icon: MessageCircle, permission: "customers.support" },
  { label: "Gmail delivery", href: "/admin/gmail-setup", icon: Mail, permission: "settings.manage" },
] satisfies { label: string; href: string; icon: typeof Users; permission: AdminPermission }[];

export default function AdminShell({
  children,
  email,
  role,
}: {
  children: React.ReactNode;
  email: string;
  role: AdminRole;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [unreadSupportCount, setUnreadSupportCount] = useState(0);
  const canManageSupport = hasAdminPermission(role, "customers.support");
  const visibleNavigation = navigation.filter(({ permission }) =>
    hasAdminPermission(role, permission),
  );
  const pageTitle =
    navigation.find((item) => item.href === pathname)?.label ??
    (pathname.startsWith("/admin/accounts")
      ? "Accounts"
      : pathname.startsWith("/admin/customers")
        ? "Customers"
        : pathname.startsWith("/admin/gmail-setup")
          ? "Gmail delivery"
          : pathname.startsWith("/admin/notifications")
            ? "Notify users"
            : pathname.startsWith("/admin/support")
              ? "Support chat"
            : "Administration");

  useEffect(() => {
    if (!canManageSupport) return;
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch("/api/admin/support?summary=1", { cache: "no-store" });
        const result = await response.json() as { unreadCount?: number; error?: string };
        if (!response.ok) throw new Error(result.error || "Could not load support alerts.");
        if (active) setUnreadSupportCount(result.unreadCount || 0);
      } catch (error) {
        console.error("Loading support inbox alerts failed", error);
      }
    };
    const timeoutId = window.setTimeout(() => void refresh(), 0);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 30_000);
    return () => {
      active = false;
      window.clearTimeout(timeoutId);
      window.clearInterval(intervalId);
    };
  }, [canManageSupport]);

  return (
    <div className={styles.app}>
      {menuOpen && (
        <button
          aria-label="Close navigation"
          className={styles.scrim}
          onClick={() => setMenuOpen(false)}
          type="button"
        />
      )}
      <aside className={`${styles.sidebar} ${menuOpen ? styles.sidebarOpen : ""}`}>
        <Link className={styles.brand} href="/admin" onClick={() => setMenuOpen(false)}>
          <span className={styles.brandMark}>F</span>
          <span>finorra<span className={styles.brandDot}>.</span></span>
        </Link>
        <div className={styles.workspace}>
          <span className={styles.workspaceIcon}><Shield size={16} aria-hidden="true" /></span>
          <span><strong>Operations</strong><small>Administration</small></span>
          <button
            aria-label="Close navigation"
            className={styles.closeMenu}
            onClick={() => setMenuOpen(false)}
            type="button"
          >
            <X size={18} />
          </button>
        </div>
        <p className={styles.navCaption}>WORKSPACE</p>
        <nav aria-label="Administration" className={styles.nav}>
          {visibleNavigation.map(({ href, icon: Icon, label }) => {
            const active = href === "/admin" ? pathname === href : pathname.startsWith(href);
            return (
              <Link
                aria-current={active ? "page" : undefined}
                className={`${styles.navItem} ${active ? styles.navActive : ""}`}
                href={href}
                key={href}
                onClick={() => setMenuOpen(false)}
              >
                <Icon size={17} aria-hidden="true" />
                <span>{label}</span>
                {href === "/admin/support" && unreadSupportCount > 0 && (
                  <span className={styles.navBadge}>
                    {unreadSupportCount > 99 ? "99+" : unreadSupportCount}
                  </span>
                )}
                {active && <ChevronRight className={styles.navChevron} size={15} aria-hidden="true" />}
              </Link>
            );
          })}
        </nav>
        <div className={styles.sidebarFooter}>
          <span className={styles.environment}><span /> Operations console</span>
          <button
            className={styles.signOut}
            onClick={() => void signOut({ callbackUrl: "/login" })}
            type="button"
          >
            Sign out <ArrowUpRight size={15} aria-hidden="true" />
          </button>
        </div>
      </aside>
      <div className={styles.main}>
        <header className={styles.topbar}>
          <button
            aria-label="Open navigation"
            className={styles.menuButton}
            onClick={() => setMenuOpen(true)}
            type="button"
          >
            <Menu size={19} aria-hidden="true" />
          </button>
          <div className={styles.breadcrumb}>
            <span>Finorra</span><ChevronRight size={14} aria-hidden="true" /><strong>{pageTitle}</strong>
          </div>
          {hasAdminPermission(role, "customers.pii.view") && (
            <form action="/admin/customers" className={styles.search} role="search">
              <Search size={16} aria-hidden="true" />
              <input aria-label="Search customers" name="search" placeholder="Search customers" />
              <kbd>↵</kbd>
            </form>
          )}
          <div className={styles.identity}>
            <span className={styles.avatar}>{email.slice(0, 1).toUpperCase()}</span>
            <span className={styles.identityText}><strong>{getAdminRoleLabel(role)}</strong><small>{email}</small></span>
          </div>
        </header>
        <main className={styles.content}>
          <AdminRoleProvider role={role}>{children}</AdminRoleProvider>
        </main>
      </div>
    </div>
  );
}
