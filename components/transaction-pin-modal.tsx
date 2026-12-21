"use client";

import { useState } from "react";
import { ShieldCheck, X } from "lucide-react";
import Link from "next/link";
import FourDigitPinInput from "@/components/four-digit-pin-input";
import styles from "./dashboard-section.module.css";

export default function TransactionPinModal({
  open,
  pending,
  error,
  confirmLabel = "Authorize transaction",
  onClose,
  onConfirm,
}: {
  open: boolean;
  pending: boolean;
  error: string;
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: (pin: string) => Promise<boolean>;
}) {
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState("");

  if (!open) return null;

  const confirm = async () => {
    if (!/^\d{4}$/.test(pin)) {
      setPinError("Enter all four digits to continue.");
      return;
    }
    setPinError("");
    const confirmed = await onConfirm(pin);
    if (!confirmed) setPin("");
  };

  return (
    <div className={styles.pinDialogBackdrop} onMouseDown={(event) => {
      if (event.target === event.currentTarget && !pending) onClose();
    }}>
      <section
        aria-describedby="transaction-pin-description"
        aria-labelledby="transaction-pin-title"
        aria-modal="true"
        className={styles.pinDialog}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !pending) onClose();
        }}
        role="dialog"
        tabIndex={-1}
      >
        <button
          aria-label="Close PIN confirmation"
          className={styles.pinDialogClose}
          disabled={pending}
          onClick={onClose}
          type="button"
        >
          <X aria-hidden="true" size={17} />
        </button>
        <span className={styles.pinDialogIcon}><ShieldCheck aria-hidden="true" size={22} /></span>
        <h2 id="transaction-pin-title">Confirm with your PIN</h2>
        <p id="transaction-pin-description">Enter your four-digit transaction PIN to securely authorize this transaction.</p>
        <FourDigitPinInput
          autoFocus
          disabled={pending}
          label="Transaction PIN"
          onChange={(nextPin) => {
            setPin(nextPin);
            setPinError("");
          }}
          value={pin}
        />
        {(pinError || error) && <p className={styles.pinDialogError} role="alert">{pinError || error}</p>}
        <button className={styles.primaryButton} disabled={pending || !/^\d{4}$/.test(pin)} onClick={() => void confirm()} type="button">
          {pending ? "Checking PIN…" : confirmLabel}
        </button>
        <Link className={styles.forgotPinLink} href="/forgot-transaction-pin">
          Forgot your PIN?
        </Link>
      </section>
    </div>
  );
}
