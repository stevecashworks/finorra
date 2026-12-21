"use client";

import { useState } from "react";
import Link from "next/link";

export default function TransactionPinResetRequestForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const requestReset = async () => {
    setPending(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/transaction-pin/reset/request", { method: "POST" });
      const result = await response.json() as { message?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "Could not request a PIN reset link.");
      setMessage(result.message || "A PIN reset link was sent to your account email. Check your spam or junk folder if it doesn't arrive.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not request a PIN reset link.");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="authForm">
      <p className="authIntro">
        We’ll send a one-time reset link to the email address on your Finorra account.
      </p>
      {message && <p className="authStatus" role="status">{message}</p>}
      {error && <p className="authError" role="alert">{error}</p>}
      <button className="authSubmit" disabled={pending} onClick={() => void requestReset()} type="button">
        {pending ? "Sending reset link..." : "Email me a reset link"}
      </button>
      <Link className="authBackLink" href="/dashboard/transfers">Back to dashboard</Link>
    </div>
  );
}
