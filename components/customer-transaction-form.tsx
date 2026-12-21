"use client";

import { CheckCircle2, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { billServices, customerDataPlans, dataPlanIds } from "@/lib/customer-transaction-options";
import type { Account } from "@/types/dashboard";
import SavedBeneficiaryPicker from "@/components/saved-beneficiary-picker";
import TransactionPinModal from "@/components/transaction-pin-modal";
import styles from "./dashboard-section.module.css";

type CustomerTransactionType = "bill_payment" | "data_purchase";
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

export default function CustomerTransactionForm({
  accounts,
  transactionPinSet,
  type,
  onTransactionComplete,
}: {
  accounts: Account[];
  transactionPinSet: boolean;
  type: CustomerTransactionType;
  onTransactionComplete: () => void;
}) {
  const [selectedSourceAccountId, setSelectedSourceAccountId] = useState("");
  const [service, setService] = useState<(typeof billServices)[number]>("Electricity");
  const [billReference, setBillReference] = useState("");
  const [amount, setAmount] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [plan, setPlan] = useState<(typeof dataPlanIds)[number]>("1gb");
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
  const isBillPayment = type === "bill_payment";

  const updateForm = (update: () => void) => {
    update();
    setError("");
    setSuccess("");
    idempotencyKey.current = null;
  };

  const submitTransaction = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (isBillPayment && (!/^\d{1,13}(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0)) {
      setError("Enter an amount greater than zero, with no more than two decimal places.");
      return;
    }
    if (!isBillPayment && !/^\d{10,15}$/.test(phoneNumber)) {
      setError("Enter a valid phone number using 10 to 15 digits.");
      return;
    }

    setPinModalError("");
    setPinModalOpen(true);
  };

  const authorizeTransaction = async (transactionPin: string): Promise<boolean> => {
    setPinModalError("");
    idempotencyKey.current ||= crypto.randomUUID();
    setPending(true);
    try {
      const result = await requestJson<{
        reference: string;
        duplicate: boolean;
        emailNotificationSent?: boolean;
      }>("/api/transactions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey.current,
        },
        body: JSON.stringify(
          isBillPayment
            ? {
                type,
                sourceAccountId,
                service,
                billReference,
                amount,
                transactionPin,
              }
            : {
                type,
                sourceAccountId,
                phoneNumber,
                plan,
                transactionPin,
              },
        ),
      });

      setUncertain(false);
      idempotencyKey.current = null;
      setAmount("");
      setBillReference("");
      setPhoneNumber("");
      setPinModalOpen(false);
      setSuccess(
        `Transaction complete. Reference: ${result.reference}${result.duplicate ? " (confirmed safely)" : ""}.${result.emailNotificationSent === false ? " The dashboard alert is available, but its email could not be sent." : ""}`,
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
        `${failure instanceof Error ? failure.message : "Could not complete the transaction."}${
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
      <section className={styles.transferPanel}>
        <div className={styles.transferHeading}>
          <div>
            <h2>Set up your transaction PIN</h2>
            <p>A four-digit transaction PIN is required to authorize payments.</p>
          </div>
          <ShieldCheck aria-hidden="true" size={22} />
        </div>
        <p className={styles.formNote}>
          Set your PIN on the Transfers page before making a bill payment or mobile data purchase.
        </p>
        <Link className={styles.primaryButton} href="/dashboard/transfers">Go to Transfers</Link>
      </section>
    );
  }

  return (
    <>
    <section className={styles.transferPanel}>
      <div className={styles.transferHeading}>
        <div>
          <h2>{isBillPayment ? "Pay a bill" : "Buy mobile data"}</h2>
          <p>
            {isBillPayment
              ? "Record an internal Finorra bill payment and debit your account."
              : "Record an internal Finorra data purchase and debit your account."}
          </p>
        </div>
        <ShieldCheck aria-hidden="true" size={22} />
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {success && <p className={styles.transferSuccess} role="status"><CheckCircle2 size={17} />{success}</p>}

      <form className={styles.transferForm} onSubmit={submitTransaction}>
        {!availableAccounts.length && (
          <p className={styles.error} role="alert">
            No active accounts are available. Create or activate an account before making a transaction.
          </p>
        )}
        <SavedBeneficiaryPicker
          current={isBillPayment
            ? billReference.trim()
              ? {
                  kind: "bill",
                  name: `${service} ending ${billReference.slice(-4)}`,
                  service,
                  billReference,
                }
              : null
            : /^\d{10,15}$/.test(phoneNumber)
              ? { kind: "data", name: `Mobile ending ${phoneNumber.slice(-4)}`, phoneNumber }
              : null}
          kind={isBillPayment ? "bill" : "data"}
          onSelect={(beneficiary) => {
            if (beneficiary.kind === "bill") {
              updateForm(() => {
                setService(beneficiary.service);
                setBillReference(beneficiary.billReference);
              });
            } else if (beneficiary.kind === "data") {
              updateForm(() => setPhoneNumber(beneficiary.phoneNumber));
            }
          }}
        />
        <label>
          Pay from account
          <select
            disabled={pending || uncertain || availableAccounts.length === 0}
            onChange={(event) => updateForm(() => setSelectedSourceAccountId(event.target.value))}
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

        {isBillPayment ? (
          <>
            <label>
              Service
              <select
                disabled={pending || uncertain}
                onChange={(event) => updateForm(() => setService(event.target.value as (typeof billServices)[number]))}
                value={service}
              >
                {billServices.map((billService) => <option key={billService}>{billService}</option>)}
              </select>
            </label>
            <label>
              Account or meter number
              <input
                autoComplete="off"
                disabled={pending || uncertain}
                maxLength={64}
                onChange={(event) => updateForm(() => setBillReference(event.target.value))}
                required
                value={billReference}
              />
            </label>
            <label>
              Amount (USD)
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
          </>
        ) : (
          <>
            <label>
              Mobile number
              <input
                autoComplete="off"
                disabled={pending || uncertain}
                inputMode="numeric"
                maxLength={15}
                onChange={(event) => updateForm(() => setPhoneNumber(event.target.value.replace(/\D/g, "").slice(0, 15)))}
                placeholder="Enter 10 to 15 digits"
                required
                value={phoneNumber}
              />
            </label>
            <label>
              Data plan
              <select
                disabled={pending || uncertain}
                onChange={(event) => updateForm(() => setPlan(event.target.value as (typeof dataPlanIds)[number]))}
                value={plan}
              >
                {dataPlanIds.map((planId) => {
                  const dataPlan = customerDataPlans[planId];
                  return (
                    <option key={planId} value={planId}>
                      {dataPlan.label} · {dataPlan.detail} · {currency.format(dataPlan.amountMinor / 100)}
                    </option>
                  );
                })}
              </select>
            </label>
          </>
        )}

        <p className={styles.formNote}>
          Finorra records this transaction in its internal ledger. No external provider is contacted.
        </p>
        <button
          className={styles.primaryButton}
          disabled={pending || uncertain || availableAccounts.length === 0}
          type="submit"
        >
          {pending ? "Processing…" : uncertain ? "Retry safely" : isBillPayment ? "Confirm bill payment" : `Buy ${customerDataPlans[plan].label}`}
        </button>
      </form>
    </section>
    <TransactionPinModal
      key={pinModalOpen ? "pin-modal-open" : "pin-modal-closed"}
      confirmLabel={uncertain ? "Retry transaction safely" : "Confirm transaction"}
      error={pinModalError}
      onClose={() => {
        setPinModalOpen(false);
        setPinModalError("");
      }}
      onConfirm={authorizeTransaction}
      open={pinModalOpen}
      pending={pending}
    />
    </>
  );
}
