"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import styles from "@/app/admin/operations.module.css";
import { hasAdminPermission } from "@/lib/admin-permissions";
import { useAdminRole } from "@/components/admin-role-context";

type Account = {
  id: string;
  name: string;
  balanceMinor: number;
  currency: string;
  status: string;
};

type Operation = "credit" | "debit" | "set_balance";

const amountPattern = /^\d{1,13}(?:\.\d{1,2})?$/;
const operations: { value: Operation; label: string }[] = [
  { value: "credit", label: "Credit account" },
  { value: "debit", label: "Debit account" },
  { value: "set_balance", label: "Set account balance" },
];

export default function AdminCustomerAccountBalanceEditor({
  account,
  onBalanceUpdated,
}: {
  account: Account;
  onBalanceUpdated: (balanceMinor: number) => void;
}) {
  const role = useAdminRole();
  const [operation, setOperation] = useState<Operation>("credit");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);

  if (!hasAdminPermission(role, "accounts.balance.adjust")) return null;

  const currency = account.currency.toUpperCase();
  const unavailableReason = account.status === "closed"
    ? "Closed accounts cannot be adjusted."
    : currency !== "USD"
      ? "Adjustments are currently supported only for USD accounts."
      : "";
  const inputsDisabled = submitting || Boolean(idempotencyKey) || Boolean(unavailableReason);

  const postAdjustment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting || unavailableReason) return;
    if (!amountPattern.test(amount.trim())) {
      setError("Enter a USD amount with up to two decimal places.");
      return;
    }
    if (reason.trim().length < 8) {
      setError("Provide a reason of at least 8 characters.");
      return;
    }

    const formattedAmount = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(Number(amount));
    const confirmation = operation === "set_balance"
      ? `Set ${account.name} to ${formattedAmount}? This adjustment posts immediately.`
      : `${operation === "credit" ? "Credit" : "Debit"} ${formattedAmount} ${operation === "credit" ? "to" : "from"} ${account.name}? This adjustment posts immediately.`;
    if (!window.confirm(confirmation)) return;

    const requestKey = idempotencyKey || crypto.randomUUID();
    setIdempotencyKey(requestKey);
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/admin/accounts/${encodeURIComponent(account.id)}/adjustments`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": requestKey,
          },
          body: JSON.stringify({
            operation,
            amount: amount.trim(),
            reason: reason.trim(),
          }),
        },
      );
      const result = await response.json() as {
        error?: string;
        balanceMinor?: number;
        emailNotificationSent?: boolean;
        journal?: { reference?: string };
      };
      if (!response.ok) {
        if (response.status < 500) setIdempotencyKey(null);
        throw new Error(result.error || "Could not post the balance adjustment.");
      }
      if (
        typeof result.balanceMinor !== "number" ||
        !Number.isSafeInteger(result.balanceMinor) ||
        result.balanceMinor < 0
      ) {
        throw new Error("The adjustment was recorded, but the updated balance could not be confirmed. Reload the customer profile.");
      }

      setIdempotencyKey(null);
      setAmount("");
      setReason("");
      onBalanceUpdated(result.balanceMinor);
      setNotice(
        `Ledger adjustment posted. Reference: ${result.journal?.reference || "recorded"}.${result.emailNotificationSent === false ? " The customer notification was saved, but its email could not be sent." : ""}`,
      );
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not post the balance adjustment. Retry the unchanged request to avoid duplicate posting.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <details>
      <summary className={styles.profileLink}>Adjust balance</summary>
      <form className={styles.adjustmentForm} onSubmit={(event) => void postAdjustment(event)}>
        {unavailableReason && <p className={styles.dataNotice}>{unavailableReason}</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}
        {notice && <p className={styles.notice} role="status">{notice}</p>}
        <label className={styles.adjustmentField}>
          Operation
          <select
            disabled={inputsDisabled}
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
            disabled={inputsDisabled}
            inputMode="decimal"
            maxLength={16}
            onChange={(event) => setAmount(event.target.value)}
            pattern="\d{1,13}(\.\d{1,2})?"
            placeholder="0.00"
            required
            value={amount}
          />
        </label>
        <label className={styles.adjustmentField}>
          Reason
          <textarea
            disabled={inputsDisabled}
            maxLength={500}
            minLength={8}
            onChange={(event) => setReason(event.target.value)}
            required
            value={reason}
          />
        </label>
        {idempotencyKey && error && (
          <p className={styles.dataNotice}>
            Retry this unchanged request to safely check whether it was already posted.
          </p>
        )}
        <button
          className={styles.adjustmentButton}
          disabled={submitting || Boolean(unavailableReason) || (Boolean(idempotencyKey) && !error)}
          type="submit"
        >
          {submitting ? "Posting adjustment…" : idempotencyKey ? "Retry same adjustment" : "Post adjustment"}
        </button>
      </form>
    </details>
  );
}
