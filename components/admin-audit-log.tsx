"use client";

import { useEffect, useState } from "react";
import styles from "@/app/admin/operations.module.css";

type AuditEntry = {
  id: string;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId: string;
  reason: string;
  previousValue?: string;
  newValue?: string;
  changedFields?: string[];
  createdAt: string;
};

export default function AdminAuditLog() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/admin/audit")
      .then(async (response) => {
        const result = (await response.json()) as { entries?: AuditEntry[]; error?: string };
        if (!response.ok) throw new Error(result.error || "Could not load audit records.");
        return result;
      })
      .then((result) => { if (active) setEntries(result.entries || []); })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : "Could not load audit records.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return (
    <section className={styles.dataPanel} aria-label="Administrative audit records">
      {error && <p className={styles.error} role="alert">{error}</p>}
      <p className={styles.metricDetail}>Showing the latest {entries.length} administrative changes.</p>
      <div className={styles.tableWrap}>
        <table className={`${styles.dataTable} ${styles.auditTable}`}>
          <caption className={styles.srOnly}>Administrative actions, affected records, changes and reasons</caption>
          <colgroup>
            <col className={styles.auditDateColumn} />
            <col className={styles.auditAdminColumn} />
            <col className={styles.auditActionColumn} />
            <col className={styles.auditRecordColumn} />
            <col className={styles.auditChangeColumn} />
            <col className={styles.auditReasonColumn} />
          </colgroup>
          <thead><tr>
            <th scope="col">Date and time</th><th scope="col">Administrator</th><th scope="col">Action</th><th scope="col">Record</th><th scope="col">Change</th><th scope="col">Reason</th>
          </tr></thead>
          <tbody>
            {loading ? (
              <tr><td className={styles.tableMessage} colSpan={6}>Loading audit records…</td></tr>
            ) : entries.length ? entries.map((entry) => (
              <tr key={entry.id}>
                <td>{new Date(entry.createdAt).toLocaleString()}</td>
                <td><span className={styles.auditActor}><strong>{entry.actorEmail}</strong></span></td>
                <td>{entry.action.replaceAll(".", " ")}</td>
                <td><span className={styles.auditActor}><strong>{entry.resourceType}</strong><small>{entry.resourceId}</small></span></td>
                <td>
                  {entry.changedFields?.length ? (
                    <span>Updated: {entry.changedFields.join(", ")}</span>
                  ) : (
                    <span className={styles.auditValue}>
                      {entry.previousValue || "—"}<span aria-hidden="true">→</span><strong>{entry.newValue || "—"}</strong>
                    </span>
                  )}
                </td>
                <td className={styles.auditReason}>{entry.reason}</td>
              </tr>
            )) : (
              <tr><td className={styles.tableMessage} colSpan={6}>No administrative changes have been recorded.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
