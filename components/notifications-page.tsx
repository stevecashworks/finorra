"use client";

import { Bell, Check, CheckCheck } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { Notification } from "@/components/notifications-menu";
import styles from "./notifications-menu.module.css";

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      const result = await response.json() as { notifications?: Notification[]; error?: string };
      if (!response.ok) throw new Error(result.error || "Could not load your notifications.");
      setNotifications(result.notifications || []);
      setError("");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load your notifications.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => void refresh(), 0);
    window.addEventListener("finorra:notifications-updated", refresh);
    return () => {
      window.clearTimeout(timeoutId);
      window.removeEventListener("finorra:notifications-updated", refresh);
    };
  }, [refresh]);

  const markRead = async (id?: string) => {
    try {
      const response = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(id ? { id } : { readAll: true }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not update your notifications.");
      const readAt = new Date().toISOString();
      setNotifications((current) => current.map((notification) =>
        (!id || notification.id === id) && !notification.readAt
          ? { ...notification, readAt }
          : notification,
      ));
      setError("");
      window.dispatchEvent(new Event("finorra:notifications-updated"));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update your notifications.");
    }
  };

  const unreadCount = notifications.filter((notification) => !notification.readAt).length;

  return (
    <section aria-label="All notifications" className={styles.pageList}>
      <div className={styles.pageHeading}>
        <div>
          <h2>All notifications</h2>
          <p>{unreadCount ? `${unreadCount} unread` : "You're all caught up"}</p>
        </div>
        {unreadCount > 0 && (
          <button className={styles.markAll} onClick={() => void markRead()} type="button">
            <CheckCheck aria-hidden="true" size={14} /> Mark all read
          </button>
        )}
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {loading && <p className={styles.empty}>Loading notifications…</p>}
      {!loading && !error && !notifications.length && (
        <p className={styles.empty}>Account activity and announcements will appear here.</p>
      )}
      <div className={styles.pageItems}>
        {notifications.map((notification) => {
          return (
            <article
              className={`${styles.pageItem} ${notification.readAt ? "" : styles.pageUnread}`}
              key={notification.id}
            >
              <span className={styles.icon}><Bell aria-hidden="true" size={15} /></span>
              <div className={styles.pageDetails}>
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
                        ? `received from ${notification.counterpartyName} for “${notification.reason}”.`
                        : notification.type === "transfer_sent"
                          ? `sent to ${notification.counterpartyName} for “${notification.reason}”.`
                          : notification.type === "transaction_credit"
                            ? `credited by Finorra for “${notification.reason}”.`
                            : `used for “${notification.reason}”.`}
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
                  <Check aria-hidden="true" size={15} />
                </button>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
