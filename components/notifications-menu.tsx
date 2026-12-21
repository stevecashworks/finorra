"use client";

import { Bell, Check, CheckCheck, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import styles from "./notifications-menu.module.css";

type TransactionNotification = {
  id: string;
  type: "transfer_sent" | "transfer_received" | "transaction_debit" | "transaction_credit";
  counterpartyName: string;
  accountLastFour: string;
  amountMinor: number;
  reference: string;
  reason: string;
  createdAt: string;
  readAt: string | null;
};

type AdminAnnouncementNotification = {
  id: string;
  type: "admin_announcement";
  category: "announcement" | "account_status" | "support_reply";
  title: string;
  message: string;
  actionLabel?: string;
  actionUrl?: string;
  createdAt: string;
  readAt: string | null;
};

export type Notification = TransactionNotification | AdminAnnouncementNotification;

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

async function loadNotifications(): Promise<Notification[]> {
  const response = await fetch("/api/notifications", { cache: "no-store" });
  const result = await response.json() as { notifications?: Notification[]; error?: string };
  if (!response.ok) throw new Error(result.error || "Could not load your notifications.");
  return result.notifications || [];
}

export default function NotificationsMenu() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const unreadNotifications = notifications.filter((notification) => !notification.readAt);
  const unreadCount = unreadNotifications.length;
  const [dismissedUnreadIds, setDismissedUnreadIds] = useState<Set<string>>(() => new Set());
  const shouldShowReminder = unreadNotifications.some((notification) => !dismissedUnreadIds.has(notification.id));

  const refresh = useCallback(async () => {
    try {
      setNotifications(await loadNotifications());
      setError("");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load your notifications.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialRefreshId = window.setTimeout(() => void refresh(), 0);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 30_000);
    const onFocus = () => void refresh();
    const onTransfer = () => void refresh();
    window.addEventListener("focus", onFocus);
    window.addEventListener("finorra:notifications-updated", onTransfer);
    return () => {
      window.clearTimeout(initialRefreshId);
      window.clearInterval(intervalId);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("finorra:notifications-updated", onTransfer);
    };
  }, [refresh]);

  const markRead = async (id?: string) => {
    const body = id ? { id } : { readAll: true };
    const response = await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await response.json() as { error?: string };
    if (!response.ok) {
      setError(result.error || "Could not update your notifications.");
      return;
    }
    const readAt = new Date().toISOString();
    setNotifications((current) => current.map((notification) =>
      (!id || notification.id === id) && !notification.readAt
        ? { ...notification, readAt }
        : notification,
    ));
    setError("");
    window.dispatchEvent(new Event("finorra:notifications-updated"));
  };

  return (
    <div className={styles.root}>
      <button
        aria-controls="finorra-notifications"
        aria-expanded={open}
        aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"}
        className={styles.trigger}
        onClick={() => {
          setOpen((current) => !current);
          if (!open) void refresh();
        }}
        type="button"
      >
        <Bell aria-hidden="true" size={18} />
        {unreadCount > 0 && <span className={styles.badge}>{unreadCount > 99 ? "99+" : unreadCount}</span>}
      </button>
      {open && (
        <section aria-label="Notifications" className={styles.panel} id="finorra-notifications">
          <div className={styles.heading}>
            <div><h2>Notifications</h2><span>{unreadCount ? `${unreadCount} unread` : "You're all caught up"}</span></div>
            {unreadCount > 0 && (
              <button className={styles.markAll} onClick={() => void markRead()} type="button">
                <CheckCheck size={14} /> Mark all read
              </button>
            )}
          </div>
          {error && <p className={styles.error} role="alert">{error}</p>}
          {loading ? <p className={styles.empty} role="status">Loading notifications…</p> : null}
          {!loading && !error && !notifications.length && (
            <p className={styles.empty}>Account activity and announcements will appear here.</p>
          )}
          <div className={styles.list}>
            {notifications.map((notification) => {
              return (
                <article className={`${styles.item} ${notification.readAt ? "" : styles.unread}`} key={notification.id}>
                  <span className={styles.icon}><Check size={15} aria-hidden="true" /></span>
                  <div className={styles.details}>
                    {notification.type === "admin_announcement" ? (
                      <>
                        <strong>{notification.title}</strong>
                        <p>{notification.message}</p>
                        {notification.actionLabel && notification.actionUrl && (
                          <Link href={notification.actionUrl}>{notification.actionLabel}</Link>
                        )}
                      </>
                    ) : (
                      <>
                        <strong>
                          Account{notification.accountLastFour ? ` ending ${notification.accountLastFour}` : ""}{" "}
                          {notification.type === "transfer_received" || notification.type === "transaction_credit"
                            ? "credited"
                            : "debited"}
                        </strong>
                        <p>
                          <b>{currency.format(notification.amountMinor / 100)}</b>{" "}
                          {notification.type === "transfer_received"
                            ? `received from ${notification.counterpartyName} for "${notification.reason}".`
                            : notification.type === "transfer_sent"
                              ? `sent to ${notification.counterpartyName} for "${notification.reason}".`
                              : notification.type === "transaction_credit"
                                ? `credited by Finorra for "${notification.reason}".`
                                : `used for "${notification.reason}".`}
                        </p>
                      </>
                    )}
                    <time dateTime={notification.createdAt}>{new Date(notification.createdAt).toLocaleString()}</time>
                    {notification.type !== "admin_announcement" && (
                      <small>Reference: {notification.reference}</small>
                    )}
                  </div>
                  {!notification.readAt && (
                    <button
                      aria-label="Mark notification as read"
                      className={styles.markOne}
                      onClick={() => void markRead(notification.id)}
                      type="button"
                    >
                      <Check size={15} />
                    </button>
                  )}
                </article>
              );
            })}
          </div>
          <Link className={styles.seeAll} href="/dashboard/notifications" onClick={() => setOpen(false)}>
            See all notifications
          </Link>
        </section>
      )}
      {shouldShowReminder && (
        <aside aria-labelledby="unread-notifications-title" className={styles.unreadDialog} role="dialog">
          <button
            aria-label="Dismiss unread notification reminder"
            className={styles.dismissDialog}
            onClick={() => setDismissedUnreadIds((current) => new Set([
              ...current,
              ...unreadNotifications.map((notification) => notification.id),
            ]))}
            type="button"
          >
            <X aria-hidden="true" size={14} />
          </button>
          <strong id="unread-notifications-title">
            You have {unreadCount} unread {unreadCount === 1 ? "notification" : "notifications"}.
          </strong>
          <Link href="/dashboard/notifications">View notifications</Link>
        </aside>
      )}
    </div>
  );
}
