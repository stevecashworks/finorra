"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import type { SupportConversation, SupportMessage, SupportSettings } from "@/lib/support-chat";
import styles from "./support-chat.module.css";

type ConversationSummary = {
  id: string;
  ownerEmail: string;
  ownerName: string;
  status: "open";
  unreadAdminCount: number;
  updatedAt: string;
  lastMessage: SupportMessage | null;
};

type InboxResult = {
  conversations: ConversationSummary[];
  settings: SupportSettings;
  page: number;
  pageCount: number;
  total: number;
};

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const result = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(result.error || "Could not update the support inbox.");
  return result;
}

export default function AdminSupportInbox({ adminEmail }: { adminEmail: string }) {
  const [inbox, setInbox] = useState<InboxResult | null>(null);
  const [conversation, setConversation] = useState<SupportConversation | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [page, setPage] = useState(1);
  const [reply, setReply] = useState("");
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refreshInbox = useCallback(async () => {
    try {
      const result = await requestJson<InboxResult>(`/api/admin/support?page=${page}`, { cache: "no-store" });
      setInbox(result);
      setSelectedId((current) => current || result.conversations[0]?.id || "");
      setError("");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load the support inbox.");
    } finally {
      setLoading(false);
    }
  }, [page]);

  const refreshConversation = useCallback(async (id: string) => {
    if (!id) {
      setConversation(null);
      return;
    }
    try {
      const result = await requestJson<{ conversation: SupportConversation }>(
        `/api/admin/support?conversationId=${encodeURIComponent(id)}`,
        { cache: "no-store" },
      );
      setConversation(result.conversation);
      if (result.conversation.unreadAdminCount) {
        await requestJson("/api/admin/support", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "mark-read", conversationId: id }),
        });
        await refreshInbox();
      }
      setError("");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load this conversation.");
    }
  }, [refreshInbox]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => void refreshInbox(), 0);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshInbox();
    }, 15_000);
    return () => {
      window.clearTimeout(timeoutId);
      window.clearInterval(intervalId);
    };
  }, [refreshInbox]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => void refreshConversation(selectedId), 0);
    const intervalId = selectedId
      ? window.setInterval(() => {
          if (document.visibilityState === "visible") void refreshConversation(selectedId);
        }, 12_000)
      : undefined;
    return () => {
      window.clearTimeout(timeoutId);
      if (intervalId) window.clearInterval(intervalId);
    };
  }, [refreshConversation, selectedId]);

  const saveSettings = async (patch: Partial<SupportSettings>) => {
    if (!inbox || pending) return;
    setPending(true);
    setError("");
    setNotice("");
    try {
      const result = await requestJson<{ settings: SupportSettings }>("/api/admin/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "settings",
          ...inbox.settings,
          ...patch,
        }),
      });
      setInbox((current) => current ? { ...current, settings: result.settings } : current);
      setNotice("Support settings saved.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not save support settings.");
    } finally {
      setPending(false);
    }
  };

  const sendReply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedId || pending || !reply.trim()) return;
    setPending(true);
    setError("");
    setNotice("");
    try {
      const result = await requestJson<{ dashboardWarning?: string; emailWarning?: string }>(
        "/api/admin/support",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ conversationId: selectedId, message: reply.trim() }),
        },
      );
      setReply("");
      setNotice(
        [result.dashboardWarning, result.emailWarning].filter(Boolean).join(" ") ||
        "Reply sent to the customer.",
      );
      await Promise.all([refreshInbox(), refreshConversation(selectedId)]);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not send the reply.");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className={styles.adminSupport}>
      <section className={styles.supportSettings} aria-label="Support chat settings">
        <div>
          <h2>Support configuration</h2>
          <p>Control the customer chat and email alerts for new incoming messages.</p>
        </div>
        {inbox && (
          <div className={styles.settingsToggles}>
            <label>
              <input
                checked={inbox.settings.supportEnabled}
                disabled={pending}
                onChange={(event) => void saveSettings({ supportEnabled: event.target.checked })}
                type="checkbox"
              />
              <span><strong>Customer chat enabled</strong><small>Allow customers to open and reply to support chats.</small></span>
            </label>
            <label>
              <input
                checked={inbox.settings.emailNotificationsEnabled}
                disabled={pending}
                onChange={(event) => void saveSettings({ emailNotificationsEnabled: event.target.checked })}
                type="checkbox"
              />
              <span><strong>Email alerts for new chats</strong><small>Send new customer messages to active support admins.</small></span>
            </label>
          </div>
        )}
      </section>
      {error && <p className={styles.supportError} role="alert">{error}</p>}
      {notice && <p className={styles.supportNotice} role="status">{notice}</p>}
      <section className={styles.inbox} aria-label="Support conversations">
        <div className={styles.conversationList}>
          <div className={styles.inboxHeading}>
            <div><h2>Conversations</h2><span>{inbox?.total || 0} total</span></div>
            <button onClick={() => void refreshInbox()} type="button">Refresh</button>
          </div>
          {loading ? <p className={styles.inboxEmpty}>Loading conversations…</p> : null}
          {!loading && inbox?.conversations.length === 0 && (
            <p className={styles.inboxEmpty}>New customer conversations will appear here.</p>
          )}
          {inbox?.conversations.map((item) => (
            <button
              aria-current={selectedId === item.id ? "true" : undefined}
              className={`${styles.conversationItem} ${selectedId === item.id ? styles.conversationSelected : ""}`}
              key={item.id}
              onClick={() => setSelectedId(item.id)}
              type="button"
            >
              <span className={styles.conversationIdentity}>
                <strong>{item.ownerName || item.ownerEmail}</strong>
                <small>{item.ownerEmail}</small>
              </span>
              {item.unreadAdminCount > 0 && (
                <span className={styles.unreadBadge}>{item.unreadAdminCount}</span>
              )}
              <span className={styles.conversationPreview}>
                {item.lastMessage?.message || "No messages"}
              </span>
              <time dateTime={new Date(item.updatedAt).toISOString()}>
                {new Date(item.updatedAt).toLocaleString()}
              </time>
            </button>
          ))}
          {inbox && inbox.pageCount > 1 && (
            <div className={styles.inboxPagination}>
              <button disabled={page <= 1} onClick={() => setPage((current) => current - 1)} type="button">Previous</button>
              <span>Page {page} of {inbox.pageCount}</span>
              <button disabled={page >= inbox.pageCount} onClick={() => setPage((current) => current + 1)} type="button">Next</button>
            </div>
          )}
        </div>
        <div className={styles.conversationPanel}>
          {!conversation ? (
            <p className={styles.inboxEmpty}>Select a conversation to view and reply.</p>
          ) : (
            <>
              <header className={styles.conversationHeader}>
                <div>
                  <h2>{conversation.ownerName || conversation.ownerEmail}</h2>
                  <a href={`mailto:${encodeURIComponent(conversation.ownerEmail)}`}>{conversation.ownerEmail}</a>
                </div>
                <span>Handled by {adminEmail}</span>
              </header>
              <div className={styles.adminMessages} aria-live="polite" aria-label="Conversation messages">
                {conversation.messages.map((item) => (
                  <article
                    className={`${styles.message} ${item.sender === "admin" ? styles.customerMessage : styles.agentMessage}`}
                    key={item.id}
                  >
                    <strong>{item.sender === "admin" ? "Finorra support" : conversation.ownerName || "Customer"}</strong>
                    <p>{item.message}</p>
                    <time dateTime={new Date(item.createdAt).toISOString()}>
                      {new Date(item.createdAt).toLocaleString()}
                    </time>
                  </article>
                ))}
              </div>
              <form className={styles.customerReplyForm} onSubmit={sendReply}>
                <label htmlFor="admin-support-reply">Reply to customer</label>
                <textarea
                  id="admin-support-reply"
                  maxLength={4000}
                  onChange={(event) => setReply(event.target.value)}
                  placeholder="Write a helpful response…"
                  required
                  rows={4}
                  value={reply}
                />
                <div className={styles.replyFooter}>
                  <span>{reply.length}/4000</span>
                  <button disabled={pending || !reply.trim()} type="submit">
                    {pending ? "Sending…" : "Send reply"}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
