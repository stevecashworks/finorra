"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import styles from "@/app/admin/operations.module.css";
import { useAdminRole } from "@/components/admin-role-context";
import { hasAdminPermission } from "@/lib/admin-permissions";

type AccountStatus = "active" | "restricted" | "suspended" | "under_review" | "closed";
type AccountDetail = {
  account: {
    id: string;
    name: string;
    type: string;
    accountNumber: string;
    balanceMinor: number;
    currency: string;
    status: AccountStatus;
    isMain: boolean;
    createdAt: string | null;
    updatedAt: string | null;
    ledgerEnabled: boolean;
    ledgerEnabledAt: string | null;
  };
  owner: {
    id: string;
    name: string;
    email: string;
    phone: string;
    dob: string;
    citizenship: string;
    address: string;
    applicationStatus: string;
    emailVerified: boolean;
    customerStatus: string;
    createdAt: string | null;
  } | null;
  canViewPii: boolean;
  canViewLedger: boolean;
  transactions: {
    id: string;
    reference: string;
    kind: string;
    status: string;
    currency: string;
    side: "debit" | "credit";
    amountMinor: number | null;
    actorEmail: string;
    reason: string;
    createdAt: string | null;
  }[];
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
};

type AdjustmentOperation = "credit" | "debit" | "set_balance";
const operations: { value: AdjustmentOperation; label: string }[] = [
  { value: "credit", label: "Credit account" },
  { value: "debit", label: "Debit account" },
  { value: "set_balance", label: "Set account balance" },
];
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const amountPattern = /^\d{1,13}(?:\.\d{1,2})?$/;

export default function AdminAccountDetail({ accountId }: { accountId: string }) {
  const role = useAdminRole();
  const canAdjust = hasAdminPermission(role, "accounts.balance.adjust");
  const [detail, setDetail] = useState<AccountDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [page, setPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);
  const [operation, setOperation] = useState<AdjustmentOperation>("credit");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [adjustmentError, setAdjustmentError] = useState("");
  const [notice, setNotice] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ page: String(page) });
    fetch(`/api/admin/accounts/${encodeURIComponent(accountId)}?${query}`)
      .then(async (response) => {
        const result = await response.json() as AccountDetail & { error?: string };
        if (!response.ok) throw new Error(result.error || "Could not load account details.");
        return result;
      })
      .then((result) => {
        if (!active) return;
        setDetail(result);
        setLoadError("");
      })
      .catch((requestError: unknown) => {
        if (active) {
          setLoadError(requestError instanceof Error ? requestError.message : "Could not load account details.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [accountId, page, reloadToken]);

  const postAdjustment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!detail || submitting) return;
    if (!amountPattern.test(amount.trim())) {
      setAdjustmentError("Enter a USD amount with up to two decimal places.");
      return;
    }

    const confirmation =
      operation === "set_balance"
        ? `Set the account balance to ${currency.format(Number(amount))}? This adjustment posts immediately.`
        : `${operation === "credit" ? "Credit" : "Debit"} ${currency.format(Number(amount))} ${operation === "credit" ? "to" : "from"} this account? This adjustment posts immediately.`;
    if (!window.confirm(confirmation)) return;

    const requestKey = idempotencyKey || crypto.randomUUID();
    setIdempotencyKey(requestKey);
    setSubmitting(true);
    setAdjustmentError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/admin/accounts/${encodeURIComponent(accountId)}/adjustments`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": requestKey,
          },
          body: JSON.stringify({ operation, amount: amount.trim(), reason: reason.trim() }),
        },
      );
      const result = await response.json() as {
        error?: string;
        journal?: { reference?: string };
      };
      if (!response.ok) {
        if (response.status < 500) setIdempotencyKey(null);
        throw new Error(result.error || "Could not post the balance adjustment.");
      }

      setIdempotencyKey(null);
      setAmount("");
      setReason("");
      setNotice(`Adjustment posted to the ledger. Reference: ${result.journal?.reference || "recorded"}.`);
      setLoading(true);
      setPage(1);
      setReloadToken((current) => current + 1);
    } catch (requestError: unknown) {
      setAdjustmentError(
        requestError instanceof Error
          ? requestError.message
          : "Could not post the balance adjustment. Retry without changing the request to avoid duplicate posting.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Link className={styles.backLink} href="/admin/accounts">Back to account directory</Link>
      {loading && !detail && <p className={styles.metricDetail} role="status">Loading account details…</p>}
      {loadError && <p className={styles.error} role="alert">{loadError}</p>}
      {detail && (
        <>
          <header className={styles.pageHeading}>
            <div>
              <p className={styles.eyebrow}>OPERATIONS / ACCOUNT RECORD</p>
              <h1>{detail.account.name}</h1>
              <p>
                {detail.account.accountNumber || "Account number unavailable"}
                {detail.account.isMain ? " · Primary account" : ""}
              </p>
            </div>
            <span className={`${styles.statusPill} ${styles[`status_${detail.account.status}`]}`}>
              {detail.account.status === "suspended"
                ? "disabled"
                : detail.account.status.replaceAll("_", " ")}
            </span>
          </header>

          <div className={styles.profileGrid}>
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div><h2>Account details</h2><p>Current recorded account state</p></div>
              </div>
              <dl className={styles.profileDetails}>
                <div><dt>Account ID</dt><dd>{detail.account.id}</dd></div>
                <div><dt>Account number</dt><dd>{detail.account.accountNumber || "Not available"}</dd></div>
                <div><dt>Type</dt><dd>{detail.account.type}</dd></div>
                <div><dt>Balance</dt><dd>{currency.format(detail.account.balanceMinor / 100)}</dd></div>
                <div><dt>Currency</dt><dd>{detail.account.currency}</dd></div>
                <div><dt>Primary account</dt><dd>{detail.account.isMain ? "Yes" : "No"}</dd></div>
                <div><dt>Opened</dt><dd>{detail.account.createdAt ? new Date(detail.account.createdAt).toLocaleString() : "—"}</dd></div>
                <div><dt>Last updated</dt><dd>{detail.account.updatedAt ? new Date(detail.account.updatedAt).toLocaleString() : "—"}</dd></div>
                <div><dt>Ledger status</dt><dd>{detail.account.ledgerEnabled ? "Enabled" : "Legacy snapshot"}</dd></div>
                {detail.account.ledgerEnabledAt && (
                  <div><dt>Ledger enabled</dt><dd>{new Date(detail.account.ledgerEnabledAt).toLocaleString()}</dd></div>
                )}
              </dl>
            </section>

            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div><h2>Account owner</h2><p>Customer details on file</p></div>
              </div>
              {detail.owner ? (
                <>
                  <dl className={styles.profileDetails}>
                    <div><dt>Name</dt><dd>{detail.owner.name}</dd></div>
                    <div><dt>Email</dt><dd>{detail.owner.email || "Not provided"}</dd></div>
                    <div>
                      <dt>Phone</dt>
                      <dd>
                        {detail.canViewPii && detail.owner.phone ? (
                          <a href={`tel:${detail.owner.phone.replace(/[^\d+]/g, "")}`}>
                            {detail.owner.phone}
                          </a>
                        ) : detail.owner.phone || "Not provided"}
                      </dd>
                    </div>
                    <div><dt>Customer status</dt><dd>{detail.owner.customerStatus.replaceAll("_", " ")}</dd></div>
                    <div><dt>Application status</dt><dd>{detail.owner.applicationStatus}</dd></div>
                    <div><dt>Email verification</dt><dd>{detail.owner.emailVerified ? "Verified" : "Not verified"}</dd></div>
                    <div><dt>Customer since</dt><dd>{detail.owner.createdAt ? new Date(detail.owner.createdAt).toLocaleDateString() : "—"}</dd></div>
                    {detail.canViewPii && (
                      <>
                        <div><dt>Date of birth</dt><dd>{detail.owner.dob || "Not provided"}</dd></div>
                        <div><dt>Citizenship</dt><dd>{detail.owner.citizenship || "Not provided"}</dd></div>
                        <div><dt>Address</dt><dd>{detail.owner.address || "Not provided"}</dd></div>
                      </>
                    )}
                  </dl>
                  {detail.canViewPii && detail.owner.email && (
                    <a
                      className={styles.profileLink}
                      href={`mailto:${encodeURIComponent(detail.owner.email)}?subject=${encodeURIComponent(`Account inquiry: ${detail.account.name}`)}`}
                    >
                      Email account owner
                    </a>
                  )}
                  {hasAdminPermission(role, "customers.view") && (
                    <Link className={styles.profileLink} href={`/admin/customers/${encodeURIComponent(detail.owner.id)}`}>
                      View customer profile
                    </Link>
                  )}
                </>
              ) : (
                <p className={styles.error} role="alert">No customer profile is linked to this account.</p>
              )}
              {!detail.canViewPii && (
                <p className={styles.dataNotice}>Personal details and owner contact actions are limited by your role.</p>
              )}
            </section>
          </div>

          {canAdjust && (
            <section className={styles.adjustmentCard} aria-labelledby="account-adjustment-heading">
              <h2 id="account-adjustment-heading">Adjust balance</h2>
              <p>
                Adjustments post immediately as balanced USD ledger entries and are recorded in the audit log.
                They change internal account records only and do not move funds through a bank or payment network.
              </p>
              {detail.account.status === "closed" && (
                <p className={styles.error} role="alert">Closed accounts cannot be adjusted.</p>
              )}
              {detail.account.currency !== "USD" && (
                <p className={styles.error} role="alert">Balance adjustments are currently supported only for USD accounts.</p>
              )}
              {adjustmentError && <p className={styles.error} role="alert">{adjustmentError}</p>}
              {notice && <p className={styles.notice} role="status">{notice}</p>}
              <form className={styles.adjustmentForm} onSubmit={(event) => void postAdjustment(event)}>
                <div className={styles.adjustmentFields}>
                  <label className={styles.adjustmentField}>
                    Operation
                    <select
                      disabled={submitting || Boolean(idempotencyKey) || detail.account.status === "closed" || detail.account.currency !== "USD"}
                      onChange={(event) => {
                        const selected = operations.find((item) => item.value === event.target.value);
                        if (selected) setOperation(selected.value);
                      }}
                      value={operation}
                    >
                      {operations.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                    </select>
                  </label>
                  <label className={styles.adjustmentField}>
                    {operation === "set_balance" ? "New balance (USD)" : "Amount (USD)"}
                    <input
                      autoComplete="off"
                      disabled={submitting || Boolean(idempotencyKey) || detail.account.status === "closed" || detail.account.currency !== "USD"}
                      inputMode="decimal"
                      maxLength={16}
                      onChange={(event) => setAmount(event.target.value)}
                      pattern="\d{1,13}(\.\d{1,2})?"
                      placeholder="0.00"
                      required
                      value={amount}
                    />
                  </label>
                </div>
                <label className={styles.adjustmentField}>
                  Reason
                  <textarea
                    disabled={submitting || Boolean(idempotencyKey) || detail.account.status === "closed" || detail.account.currency !== "USD"}
                    maxLength={500}
                    minLength={8}
                    onChange={(event) => setReason(event.target.value)}
                    required
                    value={reason}
                  />
                </label>
                {idempotencyKey && adjustmentError && (
                  <p className={styles.mutedText}>
                    Retry this unchanged request to safely check whether it was already posted.
                  </p>
                )}
                <button
                  className={styles.adjustmentButton}
                  disabled={
                    submitting ||
                    detail.account.status === "closed" ||
                    detail.account.currency !== "USD" ||
                    (Boolean(idempotencyKey) && !adjustmentError)
                  }
                  type="submit"
                >
                  {submitting ? "Posting adjustment…" : idempotencyKey ? "Retry same adjustment" : "Post adjustment"}
                </button>
              </form>
            </section>
          )}

          <section className={styles.dataPanel} aria-label="Account ledger transactions">
            <div className={styles.panelHeader}>
              <div><h2>Ledger transactions</h2><p>Posted journal entries affecting this account</p></div>
              <span className={styles.recordCount}>{detail.canViewLedger ? `${detail.total.toLocaleString()} records` : "Restricted"}</span>
            </div>
            {!detail.canViewLedger ? (
              <p className={styles.mutedText}>Your role does not have permission to view ledger transactions.</p>
            ) : (
              <>
                <div className={styles.tableWrap}>
                  <table className={styles.dataTable}>
                    <caption className={styles.srOnly}>Posted ledger transactions for this account</caption>
                    <thead>
                      <tr>
                        <th scope="col">Reference</th>
                        <th scope="col">Type</th>
                        <th scope="col">Entry</th>
                        <th scope="col">Amount</th>
                        <th scope="col">Posted by</th>
                        <th scope="col">Date</th>
                        <th scope="col">Reason</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading ? (
                        <tr><td className={styles.tableMessage} colSpan={7}>Loading ledger history…</td></tr>
                      ) : detail.transactions.length ? detail.transactions.map((transaction) => (
                        <tr key={transaction.id}>
                          <td><strong>{transaction.reference}</strong><small>{transaction.id}</small></td>
                          <td>{transaction.kind.replaceAll("_", " ")}</td>
                          <td>{transaction.side}</td>
                          <td className={styles.amount}>
                            {transaction.amountMinor === null
                              ? "Invalid amount"
                              : `${transaction.side === "credit" ? "+" : "−"}${currency.format(transaction.amountMinor / 100)}`}
                          </td>
                          <td>{transaction.actorEmail || "—"}</td>
                          <td>{transaction.createdAt ? new Date(transaction.createdAt).toLocaleString() : "—"}</td>
                          <td>{transaction.reason || "—"}</td>
                        </tr>
                      )) : (
                        <tr><td className={styles.tableMessage} colSpan={7}>No ledger transactions are recorded for this account.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className={styles.pagination}>
                  <span>Page {page} of {detail.pageCount}</span>
                  <div>
                    <button
                      className={styles.secondaryButton}
                      disabled={page <= 1 || loading}
                      onClick={() => {
                        setLoading(true);
                        setPage((current) => current - 1);
                      }}
                      type="button"
                    >
                      Previous
                    </button>
                    <button
                      className={styles.secondaryButton}
                      disabled={page >= detail.pageCount || loading}
                      onClick={() => {
                        setLoading(true);
                        setPage((current) => current + 1);
                      }}
                      type="button"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        </>
      )}
    </>
  );
}
