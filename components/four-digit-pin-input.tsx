"use client";

import { useRef } from "react";
import styles from "./dashboard-section.module.css";

export default function FourDigitPinInput({
  value,
  onChange,
  disabled = false,
  autoFocus = false,
  label = "Four-digit PIN",
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  label?: string;
}) {
  const inputs = useRef<Array<HTMLInputElement | null>>([]);

  const updateDigit = (index: number, rawValue: string) => {
    const digits = rawValue.replace(/\D/g, "");
    const next = value.padEnd(4, " ").split("");

    if (digits.length > 1) {
      const pastedDigits = digits.slice(0, 4 - index);
      pastedDigits.split("").forEach((digit, offset) => {
        next[index + offset] = digit;
      });
      onChange(next.join(""));
      inputs.current[Math.min(index + pastedDigits.length, 3)]?.focus();
      return;
    }

    next[index] = digits || " ";
    onChange(next.join(""));
    if (digits && index < 3) inputs.current[index + 1]?.focus();
  };

  return (
    <div aria-label={label} className={styles.pinInputGroup} role="group">
      {Array.from({ length: 4 }, (_, index) => (
        <input
          aria-label={`${label}, digit ${index + 1} of 4`}
          autoComplete={index === 0 ? "one-time-code" : "off"}
          autoFocus={autoFocus && index === 0}
          className={styles.pinDigit}
          disabled={disabled}
          inputMode="numeric"
          key={index}
          maxLength={4}
          onChange={(event) => updateDigit(index, event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Backspace" && (!value[index] || value[index] === " ") && index > 0) {
              inputs.current[index - 1]?.focus();
            } else if (event.key === "ArrowLeft" && index > 0) {
              inputs.current[index - 1]?.focus();
            } else if (event.key === "ArrowRight" && index < 3) {
              inputs.current[index + 1]?.focus();
            }
          }}
          pattern="[0-9]*"
          ref={(element) => { inputs.current[index] = element; }}
          type="password"
          value={value[index] || ""}
        />
      ))}
    </div>
  );
}
