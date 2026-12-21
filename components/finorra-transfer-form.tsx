"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { CheckCircle2, ShieldCheck, X } from "lucide-react";
import type { Account } from "@/types/dashboard";
import FourDigitPinInput from "@/components/four-digit-pin-input";
import SavedBeneficiaryPicker from "@/components/saved-beneficiary-picker";
import TransactionPinModal from "@/components/transaction-pin-modal";
import styles from "./dashboard-section.module.css";

type Recipient = {
  name: string;
  accountLastFour: string;
  accountType: string;
};

type RequestFailure = Error & { status?: number };

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const result = await response.json() as T & { error?: string };
  if (!response.ok) {
    const failure = new Error(result.error || "Something went wrong. Please try again.") as RequestFailure;
    failure.status = response.status;
    throw failure;
  }
  return result;
}

export default function FinorraTransferForm({
  accounts,
  transactionPinSet,
  onTransactionPinSet,
  onTransferComplete,
}: {
  accounts: Account[];
  transactionPinSet: boolean;
  onTransactionPinSet: () => void;
  onTransferComplete: () => void;
}) {
  const [pinDraft, setPinDraft] = useState("");
  const [pinConfirmation, setPinConfirmation] = useState("");
  const [pinPending, setPinPending] = useState(false);
  const [pinNotice, setPinNotice] = useState("");
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinModalError, setPinModalError] = useState("");
  const [selectedSourceAccountId, setSelectedSourceAccountId] = useState("");
  const [recipientAccountNumber, setRecipientAccountNumber] = useState("");
  const [recipient, setRecipient] = useState<Recipient | null>(null);
  const [confirmedRecipient, setConfirmedRecipient] = useState<Recipient | null>(null);
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [lookupPending, setLookupPending] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [transferPending, setTransferPending] = useState(false);
  const [transferUncertain, setTransferUncertain] = useState(false);
  const [transferError, setTransferError] = useState("");
  const [transferSuccess, setTransferSuccess] = useState("");
  const idempotencyKey = useRef<string | null>(null);
  const confirmRecipientButton = useRef<HTMLButtonElement>(null);
  const availableAccounts = accounts.filter(
    (account) => !account.status || account.status === "active",
  );
  const sourceAccountId = availableAccounts.some(
    (account) => account.id === selectedSourceAccountId,
  )
    ? selectedSourceAccountId
    : availableAccounts[0]?.id || "";

  useEffect(() => {
    if (confirmDialogOpen) confirmRecipientButton.current?.focus();
  }, [confirmDialogOpen]);

  useEffect(() => {
    if (!transactionPinSet || !/^\d{10}$/.test(recipientAccountNumber)) return;

    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      setLookupPending(true);
      void requestJson<{ recipient: Recipient }>("/api/transfers/recipient", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountNumber: recipientAccountNumber }),
        signal: controller.signal,
      })
        .then((result) => {
          if (controller.signal.aborted) return;
          setRecipient(result.recipient);
          setConfirmDialogOpen(true);
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          setLookupError(error instanceof Error ? error.message : "Could not verify this recipient.");
        })
        .finally(() => {
          if (!controller.signal.aborted) setLookupPending(false);
        });
    }, 350);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [recipientAccountNumber, transactionPinSet]);

  const setPin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPinNotice("");
    setTransferError("");
    if (!/^\d{4}$/.test(pinDraft) || !/^\d{4}$/.test(pinConfirmation)) {
      setPinNotice("Enter and confirm a four-digit PIN.");
      return;
    }
    if (pinDraft !== pinConfirmation) {
      setPinNotice("The PIN entries do not match.");
      return;
    }

    setPinPending(true);
    try {
      await requestJson("/api/transaction-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pinDraft, confirmation: pinConfirmation }),
      });
      setPinDraft("");
      setPinConfirmation("");
      setPinNotice("Your transaction PIN is set. You can now make Finorra-to-Finorra transfers.");
      onTransactionPinSet();
    } catch (error) {
      setPinNotice(error instanceof Error ? error.message : "Could not set your transaction PIN.");
    } finally {
      setPinPending(false);
    }
  };

  const clearRecipient = () => {
    setRecipientAccountNumber("");
    setRecipient(null);
    setConfirmedRecipient(null);
    setConfirmDialogOpen(false);
    setLookupError("");
    setLookupPending(false);
    setTransferError("");
    setTransferSuccess("");
    idempotencyKey.current = null;
  };

  const submitTransfer = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTransferError("");
    setTransferSuccess("");
    if (!confirmedRecipient) {
      setTransferError("Verify and confirm the recipient before continuing.");
      return;
    }
    if (!/^\d{1,13}(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
      setTransferError("Enter a transfer amount greater than zero, with no more than two decimal places.");
      return;
    }
    setPinModalError("");
    setPinModalOpen(true);
  };

  const authorizeTransfer = async (transactionPin: string): Promise<boolean> => {
    setPinModalError("");
    idempotencyKey.current ||= crypto.randomUUID();
    setTransferPending(true);
    try {
      const result = await requestJson<{
        reference: string;
        duplicate: boolean;
        emailNotificationsSent?: boolean;
      }>(
        "/api/transfers",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey.current,
          },
          body: JSON.stringify({
            sourceAccountId,
            recipientAccountNumber,
            amount,
            reason,
            transactionPin,
          }),
        },
      );
      setTransferUncertain(false);
      idempotencyKey.current = null;
      setAmount("");
      setReason("");
      setRecipientAccountNumber("");
      setRecipient(null);
      setConfirmedRecipient(null);
      setTransferSuccess(
        `Transfer complete. Reference: ${result.reference}${result.duplicate ? " (confirmed safely)" : ""}.${result.emailNotificationsSent === false ? " Dashboard alerts are available, but one or more email alerts could not be sent." : ""}`,
      );
      setPinModalOpen(false);
      window.dispatchEvent(new Event("finorra:notifications-updated"));
      onTransferComplete();
      return true;
    } catch (error) {
      const failure = error as RequestFailure;
      const uncertain = failure.status === undefined || failure.status >= 500;
      setTransferUncertain(uncertain);
      if (!uncertain) idempotencyKey.current = null;
      const message =
        `${failure instanceof Error ? failure.message : "Could not complete the transfer."}${
          uncertain ? " Retry with the same details to safely confirm the result." : ""
        }`;
      setPinModalError(message);
      setTransferError(message);
      return false;
    } finally {
      setTransferPending(false);
    }
  };

  if (!transactionPinSet) {
    return (
      <section className={styles.transferPanel}>
        <div className={styles.transferHeading}>
          <div>
            <h2>Set up your transaction PIN</h2>
            <p>Create a four-digit PIN before making a transfer.</p>
          </div>
          <ShieldCheck aria-hidden="true" size={22} />
        </div>
        <div className={styles.pinInstructions}>
          <strong>How your PIN works</strong>
          <ul>
            <li>Choose a four-digit code that is hard to guess; repeated and sequential digits are rejected.</li>
            <li>You will enter it to authorize each Finorra-to-Finorra transfer.</li>
            <li>Finorra stores a one-way hash, never the PIN itself.</li>
            <li>Four incorrect attempts temporarily lock transaction authorization for one hour.</li>
          </ul>
          <p>Never share your transaction PIN. You can reset it using a secure email link if you forget it.</p>
        </div>
        <form className={styles.transferForm} onSubmit={setPin}>
          <label>
            Create 4-digit PIN
            <FourDigitPinInput label="Create transaction PIN" onChange={setPinDraft} value={pinDraft} />
          </label>
          <label>
            Reason (optional)
            <input
              autoComplete="off"
              disabled={transferPending || transferUncertain}
              maxLength={140}
              onChange={(event) => {
                setReason(event.target.value);
                setTransferError("");
                setTransferSuccess("");
                idempotencyKey.current = null;
              }}
              placeholder="e.g. rent or reimbursement"
              value={reason}
            />
          </label>
          <label>
            Confirm 4-digit PIN
            <FourDigitPinInput label="Confirm transaction PIN" onChange={setPinConfirmation} value={pinConfirmation} />
          </label>
          {pinNotice && <p className={styles.transferNotice} role="status">{pinNotice}</p>}
          <button className={styles.primaryButton} disabled={pinPending} type="submit">
            {pinPending ? "Setting PIN…" : "Set transaction PIN"}
          </button>
        </form>
      </section>
    );
  }

  return (
    <>
      <section className={styles.transferPanel}>
        <div className={styles.transferHeading}>
          <div>
            <h2>Send to a Finorra account</h2>
            <p>Internal USD transfers only. Confirm the recipient name before authorizing.</p>
          </div>
          <ShieldCheck aria-hidden="true" size={22} />
        </div>
        {transferError && <p className={styles.error} role="alert">{transferError}</p>}
        {transferSuccess && <p className={styles.transferSuccess} role="status"><CheckCircle2 size={17} />{transferSuccess}</p>}
        {pinNotice && <p className={styles.transferNotice} role="status">{pinNotice}</p>}

        <form className={styles.transferForm} onSubmit={submitTransfer}>
          {!availableAccounts.length && (
            <p className={styles.error} role="alert">
              No active source accounts are available. Create or activate a Finorra account before transferring.
            </p>
          )}
          <label>
            From account
            <select
              disabled={transferPending || transferUncertain || availableAccounts.length === 0}
              onChange={(event) => {
                setSelectedSourceAccountId(event.target.value);
                setTransferError("");
                setTransferSuccess("");
                idempotencyKey.current = null;
              }}
              required
              value={sourceAccountId}
            >
              {accounts.map((account) => (
                <option
                  disabled={Boolean(account.status && account.status !== "active")}
                  key={account.id}
                  value={account.id}
                >
                  {account.name} · {account.type} · {currency.format(account.balance)}
                  {account.status && account.status !== "active" ? ` · ${account.status}` : ""}
                </option>
              ))}
            </select>
          </label>
          <label>
            Recipient Finorra account number
            <input
              autoComplete="off"
              disabled={transferPending || transferUncertain}
              inputMode="numeric"
              maxLength={10}
              onChange={(event) => {
                const nextAccountNumber = event.target.value.replace(/\D/g, "").slice(0, 10);
                setRecipientAccountNumber(nextAccountNumber);
                setRecipient(null);
                setConfirmedRecipient(null);
                setConfirmDialogOpen(false);
                setLookupPending(false);
                setLookupError("");
                setTransferError("");
                setTransferSuccess("");
                idempotencyKey.current = null;
              }}
              pattern="\d{10}"
              placeholder="Enter 10-digit account number"
              required
              value={recipientAccountNumber}
            />
          </label>
          <SavedBeneficiaryPicker
            current={confirmedRecipient && recipientAccountNumber
              ? { kind: "transfer", name: confirmedRecipient.name, accountNumber: recipientAccountNumber }
              : null}
            kind="transfer"
            onSelect={(beneficiary) => {
              if (beneficiary.kind !== "transfer") return;
              setRecipientAccountNumber(beneficiary.accountNumber);
              setRecipient(null);
              setConfirmedRecipient(null);
              setConfirmDialogOpen(false);
              setLookupError("");
              setTransferError("");
              setTransferSuccess("");
              idempotencyKey.current = null;
            }}
          />
          {lookupPending && <p className={styles.formNote} role="status">Verifying Finorra account…</p>}
          {lookupError && <p className={styles.error} role="alert">{lookupError}</p>}
          {confirmedRecipient && (
            <div className={styles.confirmedRecipient}>
              <span>Confirmed recipient</span>
              <strong>{confirmedRecipient.name}</strong>
              <small>{confirmedRecipient.accountType} · account ending {confirmedRecipient.accountLastFour}</small>
              <button
                disabled={transferPending || transferUncertain}
                onClick={clearRecipient}
                type="button"
              >
                Change recipient
              </button>
            </div>
          )}
          <label>
            Amount (USD)
            <input
              autoComplete="off"
              disabled={transferPending || transferUncertain}
              inputMode="decimal"
              onChange={(event) => {
                setAmount(event.target.value);
                setTransferError("");
                setTransferSuccess("");
                idempotencyKey.current = null;
              }}
              placeholder="0.00"
              required
              type="text"
              value={amount}
            />
          </label>
          <p className={styles.formNote}>Transfers are recorded in the Finorra ledger. No external-bank transfer is submitted.</p>
          <button
            className={styles.primaryButton}
            disabled={
              transferPending ||
              availableAccounts.length === 0 ||
              !confirmedRecipient
            }
            type="submit"
          >
            {transferPending ? "Processing…" : transferUncertain ? "Retry safely" : "Confirm and transfer"}
          </button>
        </form>
      </section>

      <TransactionPinModal
        key={pinModalOpen ? "pin-modal-open" : "pin-modal-closed"}
        confirmLabel={transferUncertain ? "Retry transfer safely" : "Confirm and transfer"}
        error={pinModalError}
        onClose={() => {
          setPinModalOpen(false);
          setPinModalError("");
        }}
        onConfirm={authorizeTransfer}
        open={pinModalOpen}
        pending={transferPending}
      />

      {confirmDialogOpen && recipient && (
        <div className={styles.transferDialogBackdrop}>
          <section
            aria-describedby="transfer-confirmation-description"
            aria-labelledby="transfer-confirmation-title"
            aria-modal="true"
            className={styles.transferDialog}
            onKeyDown={(event) => {
              if (event.key === "Escape") clearRecipient();
            }}
            role="dialog"
            tabIndex={-1}
          >
            <button
              aria-label="Cancel recipient confirmation"
              className={styles.transferDialogClose}
              onClick={clearRecipient}
              type="button"
            >
              <X size={18} />
            </button>
            <span className={styles.transferDialogIcon}><ShieldCheck aria-hidden="true" size={22} /></span>
            <p className={styles.eyebrow}>RECIPIENT VERIFICATION</p>
            <h2 id="transfer-confirmation-title">Confirm account holder</h2>
            <p id="transfer-confirmation-description">Make sure this is the person you intend to pay before continuing.</p>
            <strong className={styles.transferRecipientName}>{recipient.name}</strong>
            <span className={styles.transferRecipientAccount}>
              Finorra {recipient.accountType} · account ending {recipient.accountLastFour}
            </span>
            <div className={styles.transferDialogActions}>
              <button className={styles.transferCancelButton} onClick={clearRecipient} type="button">
                Cancel
              </button>
              <button
                className={styles.primaryButton}
                ref={confirmRecipientButton}
                onClick={() => {
                  setConfirmedRecipient(recipient);
                  setConfirmDialogOpen(false);
                  setTransferError("");
                }}
                type="button"
              >
                Confirm recipient
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
