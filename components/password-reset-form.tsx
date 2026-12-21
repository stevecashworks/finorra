"use client";

import { FormEvent, useState } from "react";
import { getPasswordCriteria, meetsPasswordCriteria } from "@/lib/password-policy";

export default function PasswordResetForm({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState(false);
  const criteria = getPasswordCriteria(password);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!token) {
      setError("This reset link is invalid or expired. Request a new one.");
      return;
    }
    if (!meetsPasswordCriteria(password)) {
      setError("Your password doesn't meet all the requirements.");
      return;
    }
    if (password !== confirmation) {
      setError("Your passwords don't match.");
      return;
    }

    setPending(true);
    try {
      const response = await fetch("/api/password-reset/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const result = await response.json() as { error?: string; message?: string };

      if (!response.ok) {
        setError(result.error || "This reset link is invalid or expired. Request a new one.");
        return;
      }

      setUpdated(true);
    } catch (requestError) {
      console.error("Password reset failed", requestError);
      setError("We couldn't update your password right now. Please try again.");
    } finally {
      setPending(false);
    }
  }

  if (updated) {
    return (
      <div className="authForm">
        <p className="authStatus" role="status">Your password has been reset. You can now log in with your new password.</p>
        <a className="authSubmit authResetLoginLink" href="/login">Go to log in</a>
      </div>
    );
  }

  return (
    <form className="authForm authResetForm" onSubmit={submit}>
      <label className="authField">
        <span>New password</span>
        <input
          type="password"
          name="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
      </label>
      <ul className="authResetCriteria">
        {criteria.map((criterion) => (
          <li className={criterion.met ? "isMet" : ""} key={criterion.label}>
            {criterion.met ? "✓" : "○"} {criterion.label}
          </li>
        ))}
      </ul>
      <label className="authField">
        <span>Confirm new password</span>
        <input
          type="password"
          name="confirmation"
          autoComplete="new-password"
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          required
        />
      </label>
      {error && <p className="authError" role="alert">{error}</p>}
      <button className="authSubmit" type="submit" disabled={pending}>
        {pending ? "Updating password..." : "Reset password"}
      </button>
      <a className="authBackLink" href="/login">Back to log in</a>
    </form>
  );
}
