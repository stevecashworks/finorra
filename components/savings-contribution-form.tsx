"use client";

import { CheckCircle2, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Account, SavingsGoal } from "@/types/dashboard";
import TransactionPinModal from "@/components/transaction-pin-modal";
import styles from "./dashboard-section.module.css";

type RequestFailure = Error & { status?: number };

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export default function SavingsContributionForm({
  accounts,
  goal,
  transactionPinSet,
  onTransactionComplete,
}: {
  accounts: Account[];
  goal: SavingsGoal;
  transactionPinSet: boolean;
  onTransactionComplete: () => void;
}) {
  const [selectedSourceAccountId, setSelectedSourceAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [pending, setPending] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinModalError, setPinModalError] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const idempotencyKey = useRef<string | null>(null);

  const availableAccounts = accounts.filter(
    (account) => !account.status || account.status === "active",
  );
  const sourceAccountId = availableAccounts.some(
    (account) => account.id === selectedSourceAccountId,
  )
    ? selectedSourceAccountId
    : availableAccounts[0]?.id || "";

  const updateForm = (update: () => void) => {
    update();
    setError("");
    setSuccess("");
    idempotencyKey.current = null;
  };

  const submitContribution = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!/^\d{1,13}(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
      setError("Enter a contribution greater than zero, with no more than two decimal places.");
      return;
    }

    setPinModalError("");
    setPinModalOpen(true);
  };

  const authorizeContribution = async (transactionPin: string): Promise<boolean> => {
    setPinModalError("");
    idempotencyKey.current ||= crypto.randomUUID();
    setPending(true);
    try {
      const response = await fetch("/api/transactions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey.current,
        },
        body: JSON.stringify({
          type: "savings_contribution",
          sourceAccountId,
          goalId: goal.id,
          amount,
          transactionPin,
        }),
      });
      const result = await response.json() as {
        reference?: string;
        duplicate?: boolean;
        emailNotificationSent?: boolean;
        error?: string;
      };
      if (!response.ok) {
        const failure = new Error(result.error || "Could not complete the contribution.") as RequestFailure;
        failure.status = response.status;
        throw failure;
      }

      setUncertain(false);
      idempotencyKey.current = null;
      setAmount("");
      setPinModalOpen(false);
      setSuccess(
        `Contribution complete. Reference: ${result.reference || "confirmed"}${result.duplicate ? " (confirmed safely)" : ""}.${result.emailNotificationSent === false ? " The dashboard alert is available, but its email could not be sent." : ""}`,
      );
      window.dispatchEvent(new Event("finorra:notifications-updated"));
      onTransactionComplete();
      return true;
    } catch (requestError) {
      const failure = requestError as RequestFailure;
      const resultMayBeUncertain = failure.status === undefined || failure.status >= 500;
      setUncertain(resultMayBeUncertain);
      if (!resultMayBeUncertain) idempotencyKey.current = null;
      const message =
        `${failure instanceof Error ? failure.message : "Could not complete the contribution."}${
          resultMayBeUncertain ? " Retry with the same details to safely confirm the result." : ""
        }`;
      setPinModalError(message);
      setError(message);
      return false;
    } finally {
      setPending(false);
    }
  };

  if (!transactionPinSet) {
    return (
      <div className={styles.formNote}>
        Set a transaction PIN on the Transfers page before contributing to this goal.{" "}
        <Link href="/dashboard/transfers">Go to Transfers</Link>
      </div>
    );
  }

  return (
    <>
    <form className={styles.transferForm} onSubmit={submitContribution}>
      {!availableAccounts.length && (
        <p className={styles.error} role="alert">
          No active accounts are available to fund this goal.
        </p>
      )}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {success && <p className={styles.transferSuccess} role="status"><CheckCircle2 size={17} />{success}</p>}
      <label>
        Debit account
        <select
          disabled={pending || uncertain || availableAccounts.length === 0}
          onChange={(event) => updateForm(() => setSelectedSourceAccountId(event.target.value))}
          required
          value={sourceAccountId}
        >
          {availableAccounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name} · {account.type} · {currency.format(account.balance)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Contribution amount (USD)
        <input
          autoComplete="off"
          disabled={pending || uncertain}
          inputMode="decimal"
          onChange={(event) => updateForm(() => setAmount(event.target.value))}
          placeholder="0.00"
          required
          type="text"
          value={amount}
        />
      </label>
      <p className={styles.formNote}>
        This moves value internally from your selected account to this savings goal. No external provider is contacted.
      </p>
      <button
        className={styles.primaryButton}
        disabled={pending || uncertain || availableAccounts.length === 0}
        type="submit"
      >
        <ShieldCheck size={16} />
        {pending ? "Processing…" : uncertain ? "Retry safely" : `Contribute to ${goal.name}`}
      </button>
    </form>
    <TransactionPinModal
      key={pinModalOpen ? "pin-modal-open" : "pin-modal-closed"}
      confirmLabel={uncertain ? "Retry contribution safely" : "Confirm contribution"}
      error={pinModalError}
      onClose={() => {
        setPinModalOpen(false);
        setPinModalError("");
      }}
      onConfirm={authorizeContribution}
      open={pinModalOpen}
      pending={pending}
    />
    </>
  );
}
