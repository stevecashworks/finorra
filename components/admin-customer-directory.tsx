"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import styles from "@/app/admin/operations.module.css";
import { hasAdminPermission } from "@/lib/admin-permissions";
import { useAdminRole } from "@/components/admin-role-context";

type Customer = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  maskedAccountNumber: string;
  applicationStatus: string;
  emailVerified: boolean;
  customerStatus: "active" | "suspended" | "review";
  createdAt: string | null;
};

type CustomerResponse = {
  customers: Customer[];
  page: number;
  pageCount: number;
  total: number;
};

const filters = [
  { value: "all", label: "All customers" },
  { value: "applications", label: "Applications received" },
  { value: "active", label: "Active" },
  { value: "review", label: "Under review" },
  { value: "suspended", label: "Suspended" },
];

export default function AdminCustomerDirectory({
  initialSearch,
  initialStatus,
}: {
  initialSearch: string;
  initialStatus: string;
}) {
  const role = useAdminRole();
  const canSearch = hasAdminPermission(role, "customers.pii.view");
  const canSuspend = hasAdminPermission(role, "customers.suspend");
  const canReactivate = hasAdminPermission(role, "customers.reactivate");
  const canFlag = hasAdminPermission(role, "customers.flag");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch);
  const [filter, setFilter] = useState(filters.some((item) => item.value === initialStatus) ? initialStatus : "all");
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
    fetch(`/api/admin/customers?${params}`)
      .then(async (response) => {
        const result = (await response.json()) as CustomerResponse & { error?: string };
        if (!response.ok) throw new Error(result.error || "Could not load customer records.");
        return result;
      })
      .then((result) => {
        if (!active) return;
        setError("");
        setCustomers(result.customers);
        setPageCount(result.pageCount);
        setTotal(result.total);
      })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : "Could not load customer records.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [filter, page, search]);

  const changeStatus = async (customer: Customer, status: Customer["customerStatus"]) => {
    const label = status === "suspended" ? "suspend" : status === "review" ? "flag for review" : "reinstate";
    if (!window.confirm(`Confirm you want to ${label} ${customer.firstName} ${customer.lastName}?`)) return;
    const reason = window.prompt(`Reason for this status change (at least 8 characters):`);
    if (!reason) return;
    setPendingId(customer.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/customers/${encodeURIComponent(customer.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, reason }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not update customer status.");
      setNotice(`Customer status updated to ${status.replace("_", " ")}.`);
      setCustomers((current) => current.map((item) => item.id === customer.id ? { ...item, customerStatus: status } : item));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update customer status.");
    } finally {
      setPendingId("");
    }
  };

  return (
    <section className={styles.dataPanel} aria-label="Customer records">
      <div className={styles.toolbar}>
        {canSearch && <form
          className={styles.filterForm}
          onSubmit={(event) => {
            event.preventDefault();
            const nextSearch = searchInput.trim();
            if (nextSearch !== search) setLoading(true);
            setError("");
            setPage(1);
            setSearch(nextSearch);
          }}
        >
          <label className={styles.searchLabel}>
            Search
            <input
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Name, email, phone or account"
              value={searchInput}
            />
          </label>
          <button className={styles.secondaryButton} type="submit">Search</button>
        </form>}
        <label className={styles.filterSelect}>
          Status
          <select onChange={(event) => { setLoading(true); setError(""); setFilter(event.target.value); setPage(1); }} value={filter}>
            {filters.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        <span className={styles.recordCount}>{total.toLocaleString()} records</span>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      <div className={styles.tableWrap}>
        <table className={`${styles.dataTable} ${styles.customerTable}`}>
          <caption className={styles.srOnly}>Customer directory including verification and account status</caption>
          <colgroup>
            <col className={styles.customerColumn} />
            <col className={styles.accountColumn} />
            <col className={styles.applicationColumn} />
            <col className={styles.emailColumn} />
            <col className={styles.statusColumn} />
            <col className={styles.dateColumn} />
            <col className={styles.actionsColumn} />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">Customer</th>
              <th scope="col">Account</th>
              <th scope="col">Application</th>
              <th scope="col">Email</th>
              <th scope="col">Status</th>
              <th scope="col">Joined</th>
              <th scope="col"><span className={styles.srOnly}>Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td className={styles.tableMessage} colSpan={7}>Loading customer records…</td></tr>
            ) : customers.length ? customers.map((customer) => (
              <tr key={customer.id}>
                <td>
                  <Link className={styles.customerLink} href={`/admin/customers/${encodeURIComponent(customer.id)}`}>
                    {[customer.firstName, customer.lastName].filter(Boolean).join(" ") || "Name not provided"}
                  </Link>
                  <small>{customer.email}</small>
                  {customer.phone && <small>{customer.phone}</small>}
                </td>
                <td>{customer.maskedAccountNumber}</td>
                <td><span className={styles.statusPill}>{customer.applicationStatus}</span></td>
                <td><span className={customer.emailVerified ? styles.goodText : styles.mutedText}>{customer.emailVerified ? "Verified" : "Unverified"}</span></td>
                <td><span className={`${styles.statusPill} ${styles[`status_${customer.customerStatus}`]}`}>{customer.customerStatus.replace("_", " ")}</span></td>
                <td>{customer.createdAt ? new Date(customer.createdAt).toLocaleDateString() : "—"}</td>
                <td>
                  <div className={styles.rowActions}>
                    {customer.customerStatus === "suspended"
                      ? canReactivate && <button className={styles.actionButton} disabled={pendingId === customer.id} onClick={() => void changeStatus(customer, "active")} type="button">Reinstate</button>
                      : canSuspend && <button className={styles.actionButton} disabled={pendingId === customer.id} onClick={() => void changeStatus(customer, "suspended")} type="button">Suspend</button>}
                    {customer.customerStatus === "review"
                      ? canReactivate && <button className={styles.actionButton} disabled={pendingId === customer.id} onClick={() => void changeStatus(customer, "active")} type="button">Clear flag</button>
                      : canFlag && <button className={styles.actionButton} disabled={pendingId === customer.id} onClick={() => void changeStatus(customer, "review")} type="button">Flag</button>}
                    {!canSuspend && !canReactivate && !canFlag && <span className={styles.mutedText}>Read only</span>}
                  </div>
                </td>
              </tr>
            )) : (
              <tr><td className={styles.tableMessage} colSpan={7}>No customer records match those filters.</td></tr>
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
