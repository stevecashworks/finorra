"use client";

import { useState } from "react";
import Link from "next/link";
import type { FormEvent } from "react";
import FourDigitPinInput from "@/components/four-digit-pin-input";

export default function TransactionPinResetForm({ token }: { token: string }) {
  const [pin, setPin] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (!token) {
      setError("This reset link is invalid or expired. Request a new one.");
      return;
    }
    if (!/^\d{4}$/.test(pin) || !/^\d{4}$/.test(confirmation)) {
      setError("Enter all four digits in both PIN boxes.");
      return;
    }
    if (pin !== confirmation) {
      setError("The PIN entries do not match. Check both PINs and try again.");
      return;
    }

    setPending(true);
    try {
      const response = await fetch("/api/transaction-pin/reset/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, pin, confirmation }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not reset your transaction PIN.");
      setUpdated(true);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not reset your transaction PIN.");
    } finally {
      setPending(false);
    }
  };

  if (updated) {
    return (
      <div className="authForm">
        <p className="authStatus" role="status">Your transaction PIN has been reset. You can now authorize transactions.</p>
        <Link className="authSubmit authResetLoginLink" href="/dashboard/transfers">Return to dashboard</Link>
      </div>
    );
  }

  return (
    <form className="authForm authResetForm" onSubmit={submit}>
      <label className="authField">
        <span>New transaction PIN</span>
        <FourDigitPinInput label="New transaction PIN" onChange={setPin} value={pin} />
      </label>
      <label className="authField">
        <span>Confirm transaction PIN</span>
        <FourDigitPinInput label="Confirm transaction PIN" onChange={setConfirmation} value={confirmation} />
      </label>
      {error && <p className="authError" role="alert">{error}</p>}
      <button className="authSubmit" type="submit" disabled={pending}>
        {pending ? "Updating PIN..." : "Reset transaction PIN"}
      </button>
      <Link className="authBackLink" href="/forgot-transaction-pin">Request a new reset link</Link>
    </form>
  );
}
