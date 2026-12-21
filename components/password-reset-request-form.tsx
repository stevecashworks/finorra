"use client";

import { FormEvent, useState } from "react";

export default function PasswordResetRequestForm() {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setSent(false);

    try {
      const response = await fetch("/api/password-reset/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      if (!response.ok) {
        throw new Error("Password reset request failed.");
      }

      setSent(true);
    } catch (requestError) {
      console.error("Password reset request failed", requestError);
      setError("We couldn't send reset instructions right now. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="authForm authResetForm" onSubmit={submit}>
      <label className="authField">
        <span>Email address</span>
        <input
          type="email"
          name="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
      </label>
      {sent && (
        <p className="authStatus" role="status">
          If an account with that email supports password sign-in, reset instructions will be sent.
          If they don’t arrive, check your spam or junk folder.
        </p>
      )}
      {error && <p className="authError" role="alert">{error}</p>}
      <button className="authSubmit" type="submit" disabled={pending}>
        {pending ? "Sending..." : "Send reset link"}
      </button>
    </form>
  );
}
