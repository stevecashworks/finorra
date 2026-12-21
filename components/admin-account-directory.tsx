"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import styles from "@/app/admin/operations.module.css";
import { hasAdminPermission } from "@/lib/admin-permissions";
import { useAdminRole } from "@/components/admin-role-context";

type AccountStatus = "active" | "restricted" | "suspended" | "under_review" | "closed";
type AdminAccount = {
  id: string;
  name: string;
  type: string;
  maskedAccountNumber: string;
  balance: number;
  status: AccountStatus;
  isMain: boolean;
  createdAt: string | null;
  ownerEmail: string;
  ownerName: string;
};

const statusOptions: AccountStatus[] = ["active", "restricted", "suspended", "under_review", "closed"];
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const getStatusLabel = (status: AccountStatus) =>
  status === "suspended" ? "disabled" : status.replace("_", " ");

export default function AdminAccountDirectory({
  initialSearch,
  initialStatus,
}: {
  initialSearch: string;
  initialStatus: string;
}) {
  const role = useAdminRole();
  const canSearch = hasAdminPermission(role, "customers.pii.view");
  const [accounts, setAccounts] = useState<AdminAccount[]>([]);
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch);
  const [filter, setFilter] = useState(statusOptions.find((status) => status === initialStatus) || "all");
  const [selectedStatuses, setSelectedStatuses] = useState<Record<string, AccountStatus>>({});
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [pendingId, setPendingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), status: filter });
    if (search) params.set("search", search);
    fetch(`/api/admin/accounts?${params}`)
      .then(async (response) => {
        const result = (await response.json()) as {
          accounts?: AdminAccount[];
          pageCount?: number;
          total?: number;
          error?: string;
        };
        if (!response.ok) throw new Error(result.error || "Could not load account records.");
        return result;
      })
      .then((result) => {
        if (!active) return;
        const rows = result.accounts || [];
        setError("");
        setAccounts(rows);
        setSelectedStatuses(Object.fromEntries(rows.map((account) => [account.id, account.status])));
        setPageCount(result.pageCount || 1);
        setTotal(result.total || 0);
      })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : "Could not load account records.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filter, page, search]);

  const changeStatus = async (account: AdminAccount) => {
    const status = selectedStatuses[account.id] || account.status;
    if (status === account.status) return;
    if (!window.confirm(`Change ${account.maskedAccountNumber} from ${getStatusLabel(account.status)} to ${getStatusLabel(status)}?`)) return;
    const reason = window.prompt("Reason for this status change (at least 8 characters):");
    if (!reason) return;
    setPendingId(account.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/accounts/${encodeURIComponent(account.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, reason }),
      });
      const result = (await response.json()) as {
        error?: string;
        auditWarning?: string;
        notificationWarning?: string;
        emailWarning?: string;
      };
      if (!response.ok) throw new Error(result.error || "Could not update account status.");
      setAccounts((current) => current.map((item) => item.id === account.id ? { ...item, status } : item));
      setNotice([
        `Account status updated to ${getStatusLabel(status)}.`,
        result.auditWarning,
        result.notificationWarning,
        result.emailWarning,
      ].filter(Boolean).join(" "));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update account status.");
      setSelectedStatuses((current) => ({ ...current, [account.id]: account.status }));
    } finally {
      setPendingId("");
    }
  };

  return (
    <section className={styles.dataPanel} aria-label="Account records">
      <div className={styles.toolbar}>
        {canSearch && <form className={styles.filterForm} onSubmit={(event) => {
          event.preventDefault();
          const nextSearch = searchInput.trim();
          if (nextSearch !== search) setLoading(true);
          setError("");
          setPage(1);
          setSearch(nextSearch);
        }}>
          <label className={styles.searchLabel}>
            Search
            <input onChange={(event) => setSearchInput(event.target.value)} placeholder="Customer, email or account" value={searchInput} />
          </label>
          <button className={styles.secondaryButton} type="submit">Search</button>
        </form>}
        <label className={styles.filterSelect}>
          Status
          <select onChange={(event) => { setLoading(true); setError(""); setFilter(event.target.value); setPage(1); }} value={filter}>
            <option value="all">All accounts</option>
            {statusOptions.map((status) => <option key={status} value={status}>{getStatusLabel(status)}</option>)}
          </select>
        </label>
        <span className={styles.recordCount}>{total.toLocaleString()} records</span>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      <div className={styles.tableWrap}>
        <table className={`${styles.dataTable} ${styles.accountTable}`}>
          <caption className={styles.srOnly}>Accounts, recorded balances and current account status</caption>
          <colgroup>
            <col className={styles.accountNameColumn} />
            <col className={styles.ownerColumn} />
            <col className={styles.balanceColumn} />
            <col className={styles.statusColumn} />
            <col className={styles.dateColumn} />
            <col className={styles.actionsColumn} />
          </colgroup>
          <thead><tr>
            <th scope="col">Account</th><th scope="col">Customer</th><th scope="col">Balance</th><th scope="col">Status</th><th scope="col">Opened</th><th scope="col">Update status</th>
          </tr></thead>
          <tbody>
            {loading ? (
              <tr><td className={styles.tableMessage} colSpan={6}>Loading account records…</td></tr>
            ) : accounts.length ? accounts.map((account) => (
              <tr key={account.id}>
                <td>
                  <strong>
                    <Link className={styles.customerLink} href={`/admin/accounts/${encodeURIComponent(account.id)}`}>
                      {account.name}{account.isMain ? " · Primary" : ""}
                    </Link>
                  </strong>
                  <small>{account.maskedAccountNumber} · {account.type}</small>
                  <Link className={styles.customerLink} href={`/admin/accounts/${encodeURIComponent(account.id)}`}>
                    View details
                  </Link>
                  {hasAdminPermission(role, "accounts.balance.adjust") && (
                    <Link
                      className={styles.customerLink}
                      href={`/admin/accounts/${encodeURIComponent(account.id)}#account-adjustment-heading`}
                    >
                      Adjust balance
                    </Link>
                  )}
                </td>
                <td>
                  <strong>{account.ownerName}</strong>
                  {canSearch && account.ownerEmail ? (
                    <a className={styles.customerLink} href={`mailto:${encodeURIComponent(account.ownerEmail)}`}>
                      {account.ownerEmail}
                    </a>
                  ) : <small>{account.ownerEmail}</small>}
                </td>
                <td className={styles.amount}>{currency.format(account.balance)}</td>
                <td><span className={`${styles.statusPill} ${styles[`status_${account.status}`]}`}>{getStatusLabel(account.status)}</span></td>
                <td>{account.createdAt ? new Date(account.createdAt).toLocaleDateString() : "—"}</td>
                <td>
                  {hasAdminPermission(role, "accounts.restrict") ||
                  hasAdminPermission(role, "accounts.reactivate") ||
                  hasAdminPermission(role, "accounts.close") ? (
                  <div className={styles.rowActions}>
                    <select
                      aria-label={`Set status for ${account.maskedAccountNumber}`}
                      disabled={account.status === "closed" || pendingId === account.id}
                      onChange={(event) => setSelectedStatuses((current) => ({ ...current, [account.id]: event.target.value as AccountStatus }))}
                      value={selectedStatuses[account.id] || account.status}
                    >
                      {statusOptions.filter((status) =>
                        (status !== "closed" || account.balance === 0 || account.status === "closed") &&
                        (status === account.status ||
                          (status === "active" && hasAdminPermission(role, "accounts.reactivate")) ||
                          (status === "closed" && hasAdminPermission(role, "accounts.close")) ||
                          (status !== "active" && status !== "closed" && hasAdminPermission(role, "accounts.restrict")))
                      ).map((status) => (
                        <option key={status} value={status}>{getStatusLabel(status)}</option>
                      ))}
                    </select>
                    <button className={styles.actionButton} disabled={pendingId === account.id || account.status === "closed" || (selectedStatuses[account.id] || account.status) === account.status} onClick={() => void changeStatus(account)} type="button">Save</button>
                  </div>
                  ) : <span className={styles.mutedText}>Read only</span>}
                </td>
              </tr>
            )) : (
              <tr><td className={styles.tableMessage} colSpan={6}>No account records match those filters.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className={styles.pagination}>
        <span>Page {page} of {pageCount}</span>
        <div>
          <button className={styles.secondaryButton} disabled={page <= 1 || loading} onClick={() => { setLoading(true); setPage((current) => current - 1); }} type="button">Previous</button>
          <button className={styles.secondaryButton} disabled={page >= pageCount || loading} onClick={() => { setLoading(true); setPage((current) => current + 1); }} type="button">Next</button>
        </div>
      </div>
    </section>
  );
}
