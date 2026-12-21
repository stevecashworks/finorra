"use client";

import { useEffect, useState } from "react";
import type { BeneficiaryKind, SavedBeneficiary } from "@/lib/beneficiaries";
import styles from "./dashboard-section.module.css";

type BeneficiaryDraft =
  | { kind: "transfer"; name: string; accountNumber: string }
  | {
      kind: "bill";
      name: string;
      service: "Electricity" | "Water" | "Gas" | "Internet";
      billReference: string;
    }
  | { kind: "data"; name: string; phoneNumber: string };

function describeBeneficiary(beneficiary: SavedBeneficiary) {
  if (beneficiary.kind === "transfer") return `Account ending ${beneficiary.accountNumber.slice(-4)}`;
  if (beneficiary.kind === "bill") return `${beneficiary.service} · ${beneficiary.billReference}`;
  return `Mobile · ${beneficiary.phoneNumber}`;
}

export default function SavedBeneficiaryPicker({
  kind,
  current,
  onSelect,
}: {
  kind: BeneficiaryKind;
  current: BeneficiaryDraft | null;
  onSelect: (beneficiary: SavedBeneficiary) => void;
}) {
  const [beneficiaries, setBeneficiaries] = useState<SavedBeneficiary[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const timeoutId = window.setTimeout(() => {
      void fetch("/api/beneficiaries", { cache: "no-store" })
        .then(async (response) => {
          const result = await response.json() as { beneficiaries?: SavedBeneficiary[]; error?: string };
          if (!response.ok) throw new Error(result.error || "Could not load saved beneficiaries.");
          if (active) setBeneficiaries(result.beneficiaries || []);
        })
        .catch((requestError: unknown) => {
          if (active) {
            setError(requestError instanceof Error ? requestError.message : "Could not load saved beneficiaries.");
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timeoutId);
    };
  }, []);

  const typedBeneficiaries = beneficiaries.filter((beneficiary) => beneficiary.kind === kind);
  const alreadySaved = current && typedBeneficiaries.some((beneficiary) => {
    if (beneficiary.kind !== current.kind) return false;
    if (beneficiary.kind === "transfer" && current.kind === "transfer") {
      return beneficiary.accountNumber === current.accountNumber;
    }
    if (beneficiary.kind === "bill" && current.kind === "bill") {
      return beneficiary.service === current.service && beneficiary.billReference === current.billReference;
    }
    return beneficiary.kind === "data" && current.kind === "data" &&
      beneficiary.phoneNumber === current.phoneNumber;
  });

  const saveCurrent = async () => {
    if (!current || !name.trim()) {
      setError("Enter a name to save this beneficiary.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/beneficiaries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...current, name: name.trim() }),
      });
      const result = await response.json() as { beneficiary?: SavedBeneficiary; error?: string };
      if (!response.ok) throw new Error(result.error || "Could not save this beneficiary.");
      const savedBeneficiary = result.beneficiary;
      if (!savedBeneficiary) throw new Error("The server did not return the saved beneficiary.");
      setBeneficiaries((existing) => [savedBeneficiary, ...existing]);
      setSelectedId(savedBeneficiary.id);
      setName("");
      setSaveOpen(false);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not save this beneficiary.");
    } finally {
      setSaving(false);
    }
  };

  const removeSelected = async () => {
    if (!selectedId) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/beneficiaries", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: selectedId }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not remove this beneficiary.");
      setBeneficiaries((existing) => existing.filter((beneficiary) => beneficiary.id !== selectedId));
      setSelectedId("");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not remove this beneficiary.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={styles.beneficiaryPicker}>
      <label>
        Saved beneficiaries
        <select
          disabled={loading || saving || typedBeneficiaries.length === 0}
          onChange={(event) => {
            const beneficiary = typedBeneficiaries.find((item) => item.id === event.target.value);
            setSelectedId(beneficiary?.id || "");
            if (beneficiary) onSelect(beneficiary);
          }}
          value={selectedId}
        >
          <option value="">
            {loading ? "Loading saved beneficiaries…" : typedBeneficiaries.length ? "Choose a saved beneficiary" : "No saved beneficiaries yet"}
          </option>
          {typedBeneficiaries.map((beneficiary) => (
            <option key={beneficiary.id} value={beneficiary.id}>
              {beneficiary.name} · {describeBeneficiary(beneficiary)}
            </option>
          ))}
        </select>
      </label>
      <div className={styles.beneficiaryActions}>
        {selectedId && (
          <button className={styles.beneficiaryTextButton} disabled={saving} onClick={() => void removeSelected()} type="button">
            Remove selected
          </button>
        )}
        {current && !alreadySaved && (
          <button
            className={styles.beneficiaryTextButton}
            disabled={saving}
            onClick={() => {
              setName(current.name);
              setSaveOpen((open) => !open);
              setError("");
            }}
            type="button"
          >
            {saveOpen ? "Cancel save" : "Save this beneficiary"}
          </button>
        )}
      </div>
      {saveOpen && current && (
        <div className={styles.beneficiarySaveForm}>
          <label>
            Beneficiary name
            <input maxLength={80} onChange={(event) => setName(event.target.value)} value={name} />
          </label>
          <button className={styles.primaryButton} disabled={saving || !name.trim()} onClick={() => void saveCurrent()} type="button">
            {saving ? "Saving…" : "Save beneficiary"}
          </button>
        </div>
      )}
      {error && <p className={styles.beneficiaryError} role="alert">{error}</p>}
    </div>
  );
}
