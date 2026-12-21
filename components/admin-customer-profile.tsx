"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import styles from "@/app/admin/operations.module.css";
import AdminCustomerAccountBalanceEditor from "@/components/admin-customer-account-balance-editor";
import { hasAdminPermission } from "@/lib/admin-permissions";
import { useAdminRole } from "@/components/admin-role-context";

type CustomerStatus = "active" | "suspended" | "review";

type CustomerProfile = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  maskedAccountNumber: string;
  applicationStatus: string;
  emailVerified: boolean;
  customerStatus: CustomerStatus;
  createdAt: string | null;
  dob: string;
  citizenship: string;
  address: string;
  address2: string;
  country: string;
  city: string;
  state: string;
  zip: string;
  employment: string;
  income: string;
  idType: string;
  idNumber: string;
  hasSsnLast4: boolean;
};

type AccountSummary = {
  id: string;
  name: string;
  type: string;
  maskedAccountNumber: string;
  balanceMinor: number;
  currency: string;
  status: string;
  createdAt: string | null;
};

type CustomerResponse = {
  customer: CustomerProfile;
  accounts: AccountSummary[];
  canEditProfile: boolean;
  canManageIdentity: boolean;
  canViewAccounts: boolean;
};

type ProfileDraft = Pick<
  CustomerProfile,
  | "firstName"
  | "lastName"
  | "phone"
  | "dob"
  | "citizenship"
  | "address"
  | "address2"
  | "country"
  | "city"
  | "state"
  | "zip"
  | "employment"
  | "income"
  | "idType"
  | "idNumber"
> & { ssnLast4: string };

const profileFields: {
  name: keyof Omit<ProfileDraft, "idType" | "idNumber" | "ssnLast4">;
  label: string;
  type?: string;
  autoComplete?: string;
}[] = [
  { name: "firstName", label: "First name", autoComplete: "given-name" },
  { name: "lastName", label: "Last name", autoComplete: "family-name" },
  { name: "phone", label: "Phone number", type: "tel", autoComplete: "tel" },
  { name: "dob", label: "Date of birth", type: "date" },
  { name: "citizenship", label: "Citizenship" },
  { name: "address", label: "Address line 1", autoComplete: "address-line1" },
  { name: "address2", label: "Address line 2", autoComplete: "address-line2" },
  { name: "city", label: "City", autoComplete: "address-level2" },
  { name: "state", label: "State / region", autoComplete: "address-level1" },
  { name: "zip", label: "Postal code", autoComplete: "postal-code" },
  { name: "country", label: "Country code (ISO 2-letter)" },
  { name: "employment", label: "Employment" },
  { name: "income", label: "Income range" },
];

const emptyDraft: ProfileDraft = {
  firstName: "",
  lastName: "",
  phone: "",
  dob: "",
  citizenship: "",
  address: "",
  address2: "",
  country: "",
  city: "",
  state: "",
  zip: "",
  employment: "",
  income: "",
  idType: "",
  idNumber: "",
  ssnLast4: "",
};

function formatBalance(balanceMinor: number, currency: string): string {
  const amount = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(balanceMinor / 100);
  return currency === "USD" ? `$${amount}` : `${amount} ${currency}`;
}

export default function AdminCustomerProfile({ customerId }: { customerId: string }) {
  const role = useAdminRole();
  const [detail, setDetail] = useState<CustomerResponse | null>(null);
  const [draft, setDraft] = useState<ProfileDraft>(emptyDraft);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [statusPending, setStatusPending] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/admin/customers/${encodeURIComponent(customerId)}`)
      .then(async (response) => {
        const result = await response.json() as CustomerResponse & { error?: string };
        if (!response.ok) throw new Error(result.error || "Could not load customer profile.");
        return result;
      })
      .then((result) => {
        if (!active) return;
        setDetail(result);
        setDraft({
          firstName: result.customer.firstName,
          lastName: result.customer.lastName,
          phone: result.customer.phone,
          dob: result.customer.dob,
          citizenship: result.customer.citizenship,
          address: result.customer.address,
          address2: result.customer.address2,
          country: result.customer.country,
          city: result.customer.city,
          state: result.customer.state,
          zip: result.customer.zip,
          employment: result.customer.employment,
          income: result.customer.income,
          idType: result.customer.idType,
          idNumber: result.customer.idNumber,
          ssnLast4: "",
        });
        setError("");
      })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : "Could not load customer profile.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [customerId]);

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!detail || saving) return;

    const fields: Record<string, string> = {};
    if (detail.canEditProfile) {
      for (const { name } of profileFields) fields[name] = draft[name];
    }
    if (detail.canManageIdentity) {
      fields.idType = draft.idType;
      fields.idNumber = draft.idNumber;
      fields.ssnLast4 = draft.ssnLast4;
    }

    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/customers/${encodeURIComponent(customerId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields, reason }),
      });
      const result = await response.json() as { error?: string; updatedFields?: string[] };
      if (!response.ok) throw new Error(result.error || "Could not update customer details.");

      setDetail((current) => current
        ? {
            ...current,
            customer: {
              ...current.customer,
              ...(detail.canEditProfile
                ? {
                    firstName: draft.firstName,
                    lastName: draft.lastName,
                    phone: draft.phone,
                    dob: draft.dob,
                    citizenship: draft.citizenship,
                    address: draft.address,
                    address2: draft.address2,
                    country: draft.country,
                    city: draft.city,
                    state: draft.state,
                    zip: draft.zip,
                    employment: draft.employment,
                    income: draft.income,
                  }
                : {}),
              ...(detail.canManageIdentity
                ? {
                    idType: draft.idType,
                    idNumber: draft.idNumber,
                    hasSsnLast4: draft.ssnLast4 ? true : current.customer.hasSsnLast4,
                  }
                : {}),
            },
          }
        : current);
      setDraft((current) => ({ ...current, ssnLast4: "" }));
      setReason("");
      setNotice(`Customer record updated. Changed fields: ${result.updatedFields?.join(", ") || "recorded"}.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update customer details.");
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (status: CustomerStatus) => {
    if (!detail || statusPending) return;
    const action = status === "suspended"
      ? "suspend"
      : status === "review"
        ? "flag for review"
        : "reinstate";
    if (!window.confirm(`Confirm you want to ${action} this customer?`)) return;
    const statusReason = window.prompt("Reason for this status change (at least 8 characters):");
    if (!statusReason?.trim()) return;

    setStatusPending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/customers/${encodeURIComponent(customerId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, reason: statusReason.trim() }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not update customer status.");
      setDetail((current) => current
        ? { ...current, customer: { ...current.customer, customerStatus: status } }
        : current);
      setNotice(`Customer status updated to ${status.replace("_", " ")}.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update customer status.");
    } finally {
      setStatusPending(false);
    }
  };

  return (
    <>
      <Link className={styles.backLink} href="/admin/customers">Back to customer directory</Link>
      {loading && !detail && <p className={styles.metricDetail} role="status">Loading customer profile…</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {detail && (
        <>
          <header className={styles.pageHeading}>
            <div>
              <p className={styles.eyebrow}>CUSTOMER RECORD</p>
              <h1>{[detail.customer.firstName, detail.customer.lastName].filter(Boolean).join(" ") || "Name not provided"}</h1>
              <p>{detail.customer.email}</p>
            </div>
            <div className={styles.rowActions}>
              <span className={`${styles.statusPill} ${styles[`status_${detail.customer.customerStatus}`]}`}>
                {detail.customer.customerStatus.replace("_", " ")}
              </span>
              {detail.customer.customerStatus === "suspended"
                ? hasAdminPermission(role, "customers.reactivate") && (
                    <button className={styles.actionButton} disabled={statusPending} onClick={() => void changeStatus("active")} type="button">Reinstate</button>
                  )
                : hasAdminPermission(role, "customers.suspend") && (
                    <button className={styles.actionButton} disabled={statusPending} onClick={() => void changeStatus("suspended")} type="button">Suspend</button>
                  )}
              {detail.customer.customerStatus === "review"
                ? hasAdminPermission(role, "customers.reactivate") && (
                    <button className={styles.actionButton} disabled={statusPending} onClick={() => void changeStatus("active")} type="button">Clear flag</button>
                  )
                : hasAdminPermission(role, "customers.flag") && (
                    <button className={styles.actionButton} disabled={statusPending} onClick={() => void changeStatus("review")} type="button">Flag</button>
                  )}
            </div>
          </header>

          {notice && <p className={styles.notice} role="status">{notice}</p>}

          <div className={styles.profileGrid}>
            <section className={styles.panel}>
              <div className={styles.panelHeader}><div><h2>Contact information</h2><p>Customer details on file</p></div></div>
              <dl className={styles.profileDetails}>
                <div><dt>Email address</dt><dd>{detail.customer.email}</dd></div>
                <div><dt>Phone number</dt><dd>{detail.customer.phone || "Not provided"}</dd></div>
                <div><dt>Email verification</dt><dd>{detail.customer.emailVerified ? "Verified" : "Not verified"}</dd></div>
                <div><dt>Customer since</dt><dd>{detail.customer.createdAt ? new Date(detail.customer.createdAt).toLocaleDateString() : "—"}</dd></div>
              </dl>
            </section>
            <section className={styles.panel}>
              <div className={styles.panelHeader}><div><h2>Application and account</h2><p>Current recorded state</p></div></div>
              <dl className={styles.profileDetails}>
                <div><dt>Application status</dt><dd>{detail.customer.applicationStatus}</dd></div>
                <div><dt>Primary account number</dt><dd>{detail.customer.maskedAccountNumber}</dd></div>
                <div><dt>Customer status</dt><dd>{detail.customer.customerStatus.replace("_", " ")}</dd></div>
              </dl>
            </section>
          </div>

          {(detail.canEditProfile || detail.canManageIdentity) && (
            <section className={styles.adjustmentCard} aria-labelledby="customer-edit-heading">
              <div>
                <h2 id="customer-edit-heading">Edit customer details</h2>
                <p>Changes are saved with your reason in the administrative audit log.</p>
              </div>
              <form className={styles.adjustmentForm} onSubmit={(event) => void saveProfile(event)}>
                {detail.canEditProfile && (
                  <fieldset className={styles.profileFieldset}>
                    <legend>Personal and contact details</legend>
                    <div className={styles.profileEditFields}>
                      {profileFields.map(({ name, label, type, autoComplete }) => (
                        <label className={styles.adjustmentField} key={name}>
                          {label}
                          <input
                            autoComplete={autoComplete}
                            disabled={saving}
                            maxLength={name === "phone" ? 40 : undefined}
                            onChange={(event) => setDraft((current) => ({ ...current, [name]: event.target.value }))}
                            required={name === "firstName" || name === "lastName"}
                            type={type || "text"}
                            value={draft[name]}
                          />
                        </label>
                      ))}
                    </div>
                  </fieldset>
                )}
                {detail.canManageIdentity && (
                  <fieldset className={styles.profileFieldset}>
                    <legend>Identity details</legend>
                    <div className={styles.profileEditFields}>
                      <label className={styles.adjustmentField}>
                        ID type
                        <input disabled={saving} maxLength={100} onChange={(event) => setDraft((current) => ({ ...current, idType: event.target.value }))} value={draft.idType} />
                      </label>
                      <label className={styles.adjustmentField}>
                        ID number
                        <input disabled={saving} maxLength={200} onChange={(event) => setDraft((current) => ({ ...current, idNumber: event.target.value }))} value={draft.idNumber} />
                      </label>
                      <label className={styles.adjustmentField}>
                        SSN last four
                        <input
                          autoComplete="off"
                          disabled={saving}
                          inputMode="numeric"
                          maxLength={4}
                          onChange={(event) => setDraft((current) => ({ ...current, ssnLast4: event.target.value }))}
                          pattern="\d{4}"
                          placeholder={detail.customer.hasSsnLast4 ? "On file; enter replacement" : "Not on file"}
                          value={draft.ssnLast4}
                        />
                      </label>
                    </div>
                    <p className={styles.dataNotice}>Only the last four digits are stored here. Leave the field blank to keep the current value.</p>
                  </fieldset>
                )}
                <label className={styles.adjustmentField}>
                  Reason for changes
                  <textarea
                    disabled={saving}
                    maxLength={500}
                    minLength={8}
                    onChange={(event) => setReason(event.target.value)}
                    required
                    value={reason}
                  />
                </label>
                <button className={styles.adjustmentButton} disabled={saving} type="submit">
                  {saving ? "Saving customer details…" : "Save customer details"}
                </button>
              </form>
              <p className={styles.dataNotice}>Sign-in email, verification decisions, and account numbers use dedicated workflows and cannot be changed here.</p>
            </section>
          )}

          {detail.canViewAccounts && (
            <section className={styles.dataPanel} aria-label="Customer accounts">
              <div className={styles.panelHeader}>
                <div><h2>Banking accounts</h2><p>Balances are recorded account values; adjustments post through the ledger.</p></div>
                <span className={styles.recordCount}>{detail.accounts.length.toLocaleString()} accounts</span>
              </div>
              {detail.accounts.length ? (
                <div className={styles.tableWrap}>
                  <table className={styles.dataTable}>
                    <caption className={styles.srOnly}>Customer banking accounts and recorded balances</caption>
                    <thead>
                      <tr>
                        <th scope="col">Account</th>
                        <th scope="col">Type</th>
                        <th scope="col">Account number</th>
                        <th scope="col">Balance</th>
                        <th scope="col">Status</th>
                        <th scope="col"><span className={styles.srOnly}>Actions</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.accounts.map((account) => (
                        <tr key={account.id}>
                          <td><strong>{account.name}</strong></td>
                          <td>{account.type}</td>
                          <td>{account.maskedAccountNumber}</td>
                          <td className={styles.amount}>{formatBalance(account.balanceMinor, account.currency.toUpperCase())}</td>
                          <td><span className={`${styles.statusPill} ${styles[`status_${account.status}`]}`}>{account.status.replaceAll("_", " ")}</span></td>
                          <td>
                            <Link className={styles.profileLink} href={`/admin/accounts/${encodeURIComponent(account.id)}`}>View account</Link>
                            {hasAdminPermission(role, "accounts.balance.adjust") && (
                              <AdminCustomerAccountBalanceEditor
                                account={account}
                                onBalanceUpdated={(balanceMinor) => setDetail((current) => current
                                  ? {
                                      ...current,
                                      accounts: current.accounts.map((item) =>
                                        item.id === account.id ? { ...item, balanceMinor } : item,
                                      ),
                                    }
                                  : current)}
                              />
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className={styles.emptyState}>No account records are linked to this customer.</p>
              )}
            </section>
          )}
          {!detail.canViewAccounts && (
            <p className={styles.dataNotice}>Account details are limited by your role.</p>
          )}
          <p className={styles.dataNotice}>Email and authentication changes require dedicated verification workflows. Identity changes are limited to compliance-authorized staff.</p>
        </>
      )}
    </>
  );
}
