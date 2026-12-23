"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { SupportMessage } from "@/lib/support-chat";
import styles from "./support-chat.module.css";

class SupportRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "SupportRequestError";
  }
}

type ConversationResult = {
  enabled: boolean;
  conversation: {
    messages: SupportMessage[];
    unreadCustomerCount: number;
  };
};

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const result = await response.json() as T & { error?: string };
  if (!response.ok) {
    throw new SupportRequestError(
      result.error || "Could not load support chat.",
      response.status,
    );
  }
  return result;
}

export default function CustomerSupportChat({ compact = false }: { compact?: boolean }) {
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [enabled, setEnabled] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const messageInputId = compact ? "support-message-widget" : "support-message";

  const refresh = useCallback(async () => {
    try {
      const result = await requestJson<ConversationResult>("/api/support", { cache: "no-store" });
      setMessages(result.conversation.messages || []);
      setEnabled(result.enabled);
      setNeedsSignIn(false);
      setError("");
      if (result.conversation.unreadCustomerCount) {
        await requestJson("/api/support", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "mark-read" }),
        });
        window.dispatchEvent(new Event("finorra:notifications-updated"));
      }
    } catch (requestError) {
      if (requestError instanceof SupportRequestError && requestError.status === 401) {
        setNeedsSignIn(true);
        setMessages([]);
        setError("");
        return;
      }
      setError(requestError instanceof Error ? requestError.message : "Could not load support chat.");
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => void refresh(), 0);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 15_000);
    return () => {
      window.clearTimeout(timeoutId);
      window.clearInterval(intervalId);
    };
  }, [refresh]);

  const sendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending || !message.trim()) return;
    setPending(true);
    setError("");
    setNotice("");
    try {
      const result = await requestJson<{ message: SupportMessage; emailWarning?: string }>("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: message.trim() }),
      });
      setMessage("");
      setNotice(result.emailWarning || "Message sent. A support agent will reply here.");
      await refresh();
    } catch (requestError) {
      if (requestError instanceof SupportRequestError && requestError.status === 401) {
        setNeedsSignIn(true);
        setError("");
        return;
      }
      setError(requestError instanceof Error ? requestError.message : "Could not send your message.");
    } finally {
      setPending(false);
    }
  };

  return (
    <section
      className={`${styles.customerChat} ${compact ? styles.customerChatCompact : ""}`}
      aria-label="Customer support chat"
    >
      <header className={styles.customerChatHeading}>
        <div>
          <span className={styles.chatEyebrow}>FINORRA SUPPORT</span>
          <h2>Chat with our team</h2>
          <p>Send a message and our support team will respond here and by email.</p>
        </div>
        <span className={`${styles.availability} ${enabled ? "" : styles.unavailable}`}>
          <span /> {enabled ? "Support available" : "Chat unavailable"}
        </span>
      </header>
      {needsSignIn ? (
        <div className={styles.signInPrompt}>
          <p>Sign in or create an account to chat with our support team.</p>
          <div>
            <Link href="/login">Sign in</Link>
            <Link href="/open-account">Create an account</Link>
          </div>
        </div>
      ) : (
        <>
          {error && <p className={styles.chatError} role="alert">{error}</p>}
          {notice && <p className={styles.chatNotice} role="status">{notice}</p>}
          {!loaded ? (
            <p className={styles.chatStatus} role="status">Loading your conversation…</p>
          ) : (
            <div className={styles.messageList} aria-live="polite" aria-label="Conversation messages">
              {!messages.length ? (
                <p className={styles.chatEmpty}>No messages yet. Send us a message if you need help.</p>
              ) : messages.map((item) => (
                <article
                  className={`${styles.message} ${item.sender === "customer" ? styles.customerMessage : styles.agentMessage}`}
                  key={item.id}
                >
                  <strong>{item.sender === "customer" ? "You" : "Finorra support"}</strong>
                  <p>{item.message}</p>
                  <time dateTime={new Date(item.createdAt).toISOString()}>
                    {new Date(item.createdAt).toLocaleString()}
                  </time>
                </article>
              ))}
            </div>
          )}
          {enabled ? (
            <form className={styles.customerReplyForm} onSubmit={sendMessage}>
              <label htmlFor={messageInputId}>Your message</label>
              <textarea
                id={messageInputId}
                maxLength={4000}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="How can we help?"
                required
                rows={4}
                value={message}
              />
              <div className={styles.replyFooter}>
                <span>{message.length}/4000</span>
                <button disabled={pending || !message.trim()} type="submit">
                  {pending ? "Sending…" : "Send message"}
                </button>
              </div>
            </form>
          ) : (
            <p className={styles.chatOffline}>
              Support chat is temporarily unavailable. Please try again later.
            </p>
          )}
        </>
      )}
    </section>
  );
}
