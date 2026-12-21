"use client";

import { useState } from "react";
import { Check, Eye, EyeOff } from "lucide-react";
import { getPasswordCriteria } from "@/lib/password-policy";

type PasswordFieldsProps = {
  password: string;
  passwordError?: string;
  confirmationError?: string;
  onPasswordChange: (password: string) => void;
  onConfirmationChange: (matches: boolean) => void;
};

export default function PasswordFields({
  password,
  passwordError,
  confirmationError,
  onPasswordChange,
  onConfirmationChange,
}: PasswordFieldsProps) {
  const [confirmation, setConfirmation] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmationVisible, setConfirmationVisible] = useState(false);
  const criteria = getPasswordCriteria(password);
  const strength = Math.round(
    (criteria.filter((criterion) => criterion.met).length / criteria.length) * 100,
  );
  const strengthLabel = strength <= 35 ? "Weak" : strength <= 70 ? "Fair" : "Strong";
  const mismatch = confirmation.length > 0 && confirmation !== password;

  const updatePassword = (value: string) => {
    onPasswordChange(value);
    onConfirmationChange(confirmation.length > 0 && confirmation === value);
  };

  const updateConfirmation = (value: string) => {
    setConfirmation(value);
    onConfirmationChange(value.length > 0 && value === password);
  };

  return (
    <>
      <div className="signupField signupPasswordField">
        <span id="password-label">Password</span>
        <div className="signupPasswordInputWrap">
          <input
            aria-labelledby="password-label"
            aria-describedby="password-strength password-criteria"
            aria-invalid={Boolean(passwordError)}
            value={password}
            onChange={(event) => updatePassword(event.target.value)}
            type={passwordVisible ? "text" : "password"}
            placeholder="Create a strong password"
            autoComplete="new-password"
          />
          <button
            className="signupPasswordReveal"
            type="button"
            aria-label={passwordVisible ? "Hide password" : "Show password"}
            title={passwordVisible ? "Hide password" : "Show password"}
            onClick={() => setPasswordVisible((visible) => !visible)}
          >
            {passwordVisible ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </div>
        <div className="signupPasswordStrength" id="password-strength">
          <div
            className="signupPasswordMeter"
            role="progressbar"
            aria-label="Password strength"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={strength}
            aria-valuetext={`${strength}% ${strengthLabel}`}
          >
            <span
              className={`signupPasswordMeterFill signupPasswordMeter${strengthLabel}`}
              style={{ width: `${strength}%` }}
            />
          </div>
          <span className={`signupPasswordStrengthLabel signupPasswordStrength${strengthLabel}`}>
            {strength}% · {strengthLabel}
          </span>
        </div>
        <ul className="signupPasswordCriteria" id="password-criteria">
          {criteria.map((criterion) => (
            <li className={criterion.met ? "signupCriterionMet" : ""} key={criterion.label}>
              <span className="signupCriterionMark" aria-hidden="true">
                {criterion.met && <Check size={12} />}
              </span>
              {criterion.label}
            </li>
          ))}
        </ul>
        {passwordError && <small className="signupError">{passwordError}</small>}
      </div>
      <div className="signupField">
        <span id="confirm-password-label">Repeat password</span>
        <div className="signupPasswordInputWrap">
          <input
            aria-labelledby="confirm-password-label"
            aria-describedby={confirmationError || mismatch ? "confirm-password-error" : undefined}
            aria-invalid={Boolean(confirmationError || mismatch)}
            value={confirmation}
            onChange={(event) => updateConfirmation(event.target.value)}
            type={confirmationVisible ? "text" : "password"}
            placeholder="Repeat your password"
            autoComplete="new-password"
          />
          <button
            className="signupPasswordReveal"
            type="button"
            aria-label={confirmationVisible ? "Hide repeated password" : "Show repeated password"}
            title={confirmationVisible ? "Hide repeated password" : "Show repeated password"}
            onClick={() => setConfirmationVisible((visible) => !visible)}
          >
            {confirmationVisible ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </div>
        {(confirmationError || mismatch) && (
          <small className="signupError" id="confirm-password-error" role="alert">
            {mismatch ? "Passwords do not match." : confirmationError}
          </small>
        )}
      </div>
    </>
  );
}
