"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import styles from "@/app/admin/operations.module.css";

type Recipient = {
  id: string;
  name: string;
  email: string;
};

type RecipientResponse = {
  recipients?: Recipient[];
  page?: number;
  pageCount?: number;
  total?: number;
  error?: string;
};

type SendResponse = {
  dashboardCount?: number;
  emailSentCount?: number;
  emailFailedCount?: number;
  emailWarning?: string;
  error?: string;
};

export default function AdminNotificationComposer() {
  const [audience, setAudience] = useState<"all" | "selected">("all");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [total, setTotal] = useState(0);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [selectedUsers, setSelectedUsers] = useState<Record<string, Recipient>>({});
  const [loadingRecipients, setLoadingRecipients] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (audience !== "selected") return;
    let active = true;
    const params = new URLSearchParams({ page: String(page) });
    if (search) params.set("search", search);

    fetch(`/api/admin/notifications?${params}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as RecipientResponse;
        if (!response.ok) throw new Error(result.error || "Could not load user accounts.");
        return result;
      })
      .then((result) => {
        if (!active) return;
        setRecipients(result.recipients || []);
        setPageCount(result.pageCount || 1);
        setTotal(result.total || 0);
        setError("");
      })
      .catch((requestError: unknown) => {
        if (active) {
          setRecipients([]);
          setError(requestError instanceof Error ? requestError.message : "Could not load user accounts.");
        }
      })
      .finally(() => {
        if (active) setLoadingRecipients(false);
      });

    return () => {
      active = false;
    };
  }, [audience, page, search]);

  const toggleRecipient = (recipient: Recipient) => {
    setSelectedUsers((current) => {
      const next = { ...current };
      if (next[recipient.id]) delete next[recipient.id];
      else next[recipient.id] = recipient;
      return next;
    });
  };

  const searchUsers = () => {
    const nextSearch = searchInput.trim();
    if (nextSearch === search) return;
    setLoadingRecipients(true);
    setPage(1);
    setSearch(nextSearch);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const recipientIds = Object.keys(selectedUsers);
    if (audience === "selected" && !recipientIds.length) {
      setError("Select at least one user to receive this announcement.");
      return;
    }
    if (audience === "all" && !window.confirm("Send this announcement to all eligible customer accounts?")) {
      return;
    }

    setPending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          message,
          audience: audience === "all" ? { audience: "all" } : { audience: "selected", recipientIds },
        }),
      });
      const result = await response.json() as SendResponse;
      if (!response.ok) throw new Error(result.error || "Could not send this announcement.");

      const dashboardCount = result.dashboardCount || 0;
      const emailSentCount = result.emailSentCount || 0;
      const emailFailedCount = result.emailFailedCount || 0;
      const emailSummary = emailFailedCount
        ? `Dashboard notification created for ${dashboardCount} user${dashboardCount === 1 ? "" : "s"}. Email sent to ${emailSentCount}; ${emailFailedCount} failed.`
        : `Dashboard notification and email sent to ${dashboardCount} user${dashboardCount === 1 ? "" : "s"}.`;
      setNotice(result.emailWarning ? `${emailSummary} ${result.emailWarning}` : emailSummary);
      setTitle("");
      setMessage("");
      setSelectedUsers({});
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not send this announcement.");
    } finally {
      setPending(false);
    }
  };

  return (
    <form className={styles.notificationForm} onSubmit={(event) => void submit(event)}>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p className={styles.notice} role="status">{notice}</p>}

      <fieldset className={styles.notificationAudience}>
        <legend>Recipients</legend>
        <label>
          <input
            checked={audience === "all"}
            name="audience"
            onChange={() => setAudience("all")}
            type="radio"
          />
          All users
        </label>
        <label>
          <input
            checked={audience === "selected"}
            name="audience"
            onChange={() => {
              setAudience("selected");
              setLoadingRecipients(true);
            }}
            type="radio"
          />
          Select one or more users
        </label>
      </fieldset>

      {audience === "selected" && (
        <section className={styles.notificationRecipientPanel} aria-label="Select announcement recipients">
          <div className={styles.notificationSearch} role="search">
            <label>
              Search users by name or email
              <input
                onChange={(event) => setSearchInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    searchUsers();
                  }
                }}
                value={searchInput}
              />
            </label>
            <button className={styles.secondaryButton} onClick={searchUsers} type="button">Search</button>
          </div>

          <p className={styles.notificationSelectionCount}>
            {Object.keys(selectedUsers).length} selected · {total.toLocaleString()} matching users
          </p>

          {loadingRecipients ? (
            <p className={styles.status} role="status">Loading users…</p>
          ) : recipients.length ? (
            <div className={styles.notificationRecipientList}>
              {recipients.map((recipient) => (
                <label className={styles.notificationRecipient} key={recipient.id}>
                  <input
                    checked={Boolean(selectedUsers[recipient.id])}
                    onChange={() => toggleRecipient(recipient)}
                    type="checkbox"
                  />
                  <span><strong>{recipient.name}</strong><small>{recipient.email}</small></span>
                </label>
              ))}
            </div>
          ) : (
            <p className={styles.status}>No users match that search.</p>
          )}

          <div className={styles.pagination}>
            <span>Page {page} of {pageCount}</span>
            <div>
              <button
                className={styles.secondaryButton}
                disabled={page <= 1 || loadingRecipients}
                onClick={() => { setLoadingRecipients(true); setPage((current) => current - 1); }}
                type="button"
              >
                Previous
              </button>
              <button
                className={styles.secondaryButton}
                disabled={page >= pageCount || loadingRecipients}
                onClick={() => { setLoadingRecipients(true); setPage((current) => current + 1); }}
                type="button"
              >
                Next
              </button>
            </div>
          </div>
        </section>
      )}

      <label className={styles.notificationField}>
        Subject
        <input
          maxLength={120}
          onChange={(event) => setTitle(event.target.value)}
          required
          value={title}
        />
      </label>
      <label className={styles.notificationField}>
        Message
        <textarea
          maxLength={4000}
          onChange={(event) => setMessage(event.target.value)}
          required
          rows={7}
          value={message}
        />
      </label>
      <p className={styles.formNote}>
        Each selected user receives an unread dashboard notification and an individual email.
      </p>
      <button className={styles.adjustmentButton} disabled={pending} type="submit">
        {pending ? "Sending notifications…" : "Send notification"}
      </button>
    </form>
  );
}
