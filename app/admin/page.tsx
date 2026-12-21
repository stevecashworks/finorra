import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Building2,
  Clock3,
  Mail,
  ShieldAlert,
  Users,
} from "lucide-react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getDatabase } from "@/lib/mongodb";
import { getAdminContextForPermission } from "@/lib/admin-auth";
import { hasAdminPermission } from "@/lib/admin-permissions";
import styles from "./operations.module.css";

export const instant = false;

export default function AdminDashboardPage() {
  return (
    <Suspense fallback={<p role="status">Loading operations overview…</p>}>
      <AdminDashboardContent />
    </Suspense>
  );
}

async function AdminDashboardContent() {
  await connection();
  const admin = await getAdminContextForPermission("dashboard.view");
  if (!admin) redirect("/login");
  const canViewCustomerPii = hasAdminPermission(admin.role, "customers.pii.view");
  const canManageSettings = hasAdminPermission(admin.role, "settings.manage");
  const db = await getDatabase();
  const adminEmails = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  const customers = { email: { $nin: adminEmails } };
  const accounts = db.collection("accounts");
  const users = db.collection("users");

  const [
    customerCount,
    suspendedCustomers,
    receivedApplications,
    verifiedCustomers,
    accountCount,
    accountBalanceResult,
    unlinkedLegacyBalanceResult,
    recentCustomers,
    restrictedAccounts,
  ] = await Promise.all([
    users.countDocuments(customers),
    users.countDocuments({ ...customers, customerStatus: "suspended" }),
    users.countDocuments({ ...customers, applicationStatus: "received" }),
    users.countDocuments({ ...customers, emailVerifiedAt: { $type: "date" } }),
    accounts.countDocuments(),
    accounts.aggregate([{ $group: { _id: null, total: { $sum: "$balance" } } }]).toArray(),
    users
      .aggregate([
        { $match: { ...customers, balance: { $type: "number" } } },
        {
          $lookup: {
            from: "accounts",
            localField: "email",
            foreignField: "ownerEmail",
            as: "linkedAccounts",
          },
        },
        { $match: { $expr: { $eq: [{ $size: "$linkedAccounts" }, 0] } } },
        { $group: { _id: null, total: { $sum: "$balance" } } },
      ])
      .toArray(),
    users
      .find(customers, {
        projection: { firstName: 1, lastName: 1, email: 1, applicationStatus: 1, createdAt: 1 },
      })
      .sort({ createdAt: -1 })
      .limit(6)
      .toArray(),
    accounts.countDocuments({ status: { $in: ["restricted", "suspended", "under_review"] } }),
  ]);
  const totalBalance =
    (typeof accountBalanceResult[0]?.total === "number" ? accountBalanceResult[0].total : 0) +
    (typeof unlinkedLegacyBalanceResult[0]?.total === "number" ? unlinkedLegacyBalanceResult[0].total : 0);
  const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

  const metrics = [
    { label: "Customers", value: customerCount.toLocaleString(), detail: "Registered customer profiles", icon: Users },
    { label: "Account balances", value: currency.format(totalBalance), detail: `${accountCount.toLocaleString()} recorded accounts · USD`, icon: Building2 },
    { label: "Applications received", value: receivedApplications.toLocaleString(), detail: "Customer applications on file", icon: Clock3 },
    { label: "Records requiring attention", value: (suspendedCustomers + restrictedAccounts).toLocaleString(), detail: `${suspendedCustomers} suspended customers · ${restrictedAccounts} restricted accounts`, icon: ShieldAlert },
  ];

  return (
    <div className={styles.page}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>OPERATIONS / OVERVIEW</p>
          <h1>Operations overview</h1>
          <p>Current activity across customer and account records.</p>
        </div>
        <div className={styles.adminHeaderActions}>
          {canManageSettings && (
            <Link className={styles.gmailReconnectLink} href="/admin/gmail-setup">
              <Mail size={15} aria-hidden="true" />
              Reconnect Gmail
            </Link>
          )}
          <span className={styles.asOf}>Current database records</span>
        </div>
      </header>

      <section aria-label="Key operating metrics" className={styles.metrics}>
        {metrics.map(({ label, value, detail, icon: Icon }) => (
          <article className={styles.metric} key={label}>
            <div className={styles.metricTop}>
              <span className={styles.metricIcon}><Icon size={18} aria-hidden="true" /></span>
              <span className={styles.metricTrend}><ArrowUpRight size={14} aria-hidden="true" /> Current</span>
            </div>
            <p className={styles.metricLabel}>{label}</p>
            <strong className={styles.metricValue}>{value}</strong>
            <span className={styles.metricDetail}>{detail}</span>
          </article>
        ))}
      </section>

      <div className={styles.dashboardGrid}>
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div><h2>Recent customer registrations</h2><p>Latest profiles created in Finorra</p></div>
            <Link href="/admin/customers">View customers <ArrowRight size={14} aria-hidden="true" /></Link>
          </div>
          {recentCustomers.length ? (
            <div className={styles.recentList}>
              {recentCustomers.map((customer) => (
                <div className={styles.recentRow} key={String(customer._id)}>
                  <span className={styles.customerAvatar}>
                    {canViewCustomerPii
                      ? String(customer.firstName || customer.email || "C").slice(0, 1).toUpperCase()
                      : "C"}
                  </span>
                  <span className={styles.recentIdentity}>
                    <strong>
                      {canViewCustomerPii
                        ? [customer.firstName, customer.lastName].filter(Boolean).join(" ") || "Name not provided"
                        : `Customer ${String(customer._id).slice(-6)}`}
                    </strong>
                    {canViewCustomerPii && <small>{customer.email}</small>}
                  </span>
                  <span className={customer.applicationStatus === "received" ? styles.badgeAttention : styles.badge}>
                    {customer.applicationStatus || "Profile"}
                  </span>
                  <span className={styles.recentDate}>
                    {customer.createdAt ? new Date(customer.createdAt).toLocaleDateString() : "—"}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className={styles.emptyState}>No customer profiles have been created yet.</div>
          )}
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div><h2>Operations queue</h2><p>Records that may need follow-up</p></div>
            <span className={styles.queueIcon}><Clock3 size={18} aria-hidden="true" /></span>
          </div>
          <div className={styles.queueRow}>
            <span className={styles.queueSymbol}><ArrowDownRight size={17} aria-hidden="true" /></span>
            <span><strong>Applications received</strong><small>Customer submissions</small></span>
            <b>{receivedApplications}</b>
            <Link aria-label="View applications" href="/admin/customers?status=applications"><ArrowRight size={16} /></Link>
          </div>
          <div className={styles.queueRow}>
            <span className={styles.queueSymbol}><ShieldAlert size={17} aria-hidden="true" /></span>
            <span><strong>Suspended customers</strong><small>Access restricted</small></span>
            <b>{suspendedCustomers}</b>
            <Link aria-label="View suspended customers" href="/admin/customers?status=suspended"><ArrowRight size={16} /></Link>
          </div>
          <div className={styles.queueRow}>
            <span className={styles.queueSymbol}><Building2 size={17} aria-hidden="true" /></span>
            <span><strong>Restricted accounts</strong><small>Account access limited or under review</small></span>
            <b>{restrictedAccounts}</b>
            <Link aria-label="View account records" href="/admin/accounts"><ArrowRight size={16} /></Link>
          </div>
          <div className={styles.verificationNote}>
            <span><ShieldAlert size={15} aria-hidden="true" /></span>
            {verifiedCustomers.toLocaleString()} customer email addresses have been verified.
          </div>
        </section>
      </div>
      <p className={styles.dataNotice}>
        Balances reflect current stored account records and legacy customer balances where no account
        record exists. This overview does not adjust account balances.
      </p>
    </div>
  );
}
