"use client";

import {
  ArrowDownLeft,
  ArrowRightLeft,
  Copy,
  CreditCard,
  LayoutDashboard,
  LockKeyhole,
  MessageCircle,
  Menu,
  Bell,
  PiggyBank,
  Plus,
  ShieldCheck,
  Smartphone,
  TrendingUp,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { signOut } from "next-auth/react";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import AccountMenu from "@/components/account-menu";
import CustomerTransactionForm from "@/components/customer-transaction-form";
import FinorraTransferForm from "@/components/finorra-transfer-form";
import NotificationsMenu from "@/components/notifications-menu";
import NotificationsPage from "@/components/notifications-page";
import CustomerSupportChat from "@/components/customer-support-chat";
import SavingsContributionForm from "@/components/savings-contribution-form";
import ThemeToggle from "@/components/theme-toggle";
import type { DashboardSectionKey } from "@/app/dashboard/[section]/page";
import type { Account, CustomerTransaction, DashboardProfile, SavingsGoal } from "@/types/dashboard";
import styles from "./dashboard-section.module.css";

type Loan = {
  id: string;
  amount: number;
  termMonths: number;
  purpose: string;
  status: string;
  submittedAt: string;
};

type NavItem = {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
  key: DashboardSectionKey | "overview";
};

const navItems: NavItem[] = [
  { label: "Overview", href: "/dashboard", icon: LayoutDashboard, key: "overview" },
  { label: "Accounts", href: "/dashboard/accounts", icon: Wallet, key: "accounts" },
  { label: "Transfers", href: "/dashboard/transfers", icon: ArrowRightLeft, key: "transfers" },
  { label: "Bill payments", href: "/dashboard/bill-payments", icon: Zap, key: "bill-payments" },
  { label: "Buy data", href: "/dashboard/buy-data", icon: Smartphone, key: "buy-data" },
  { label: "Savings", href: "/dashboard/savings", icon: PiggyBank, key: "savings" },
  { label: "Cards", href: "/dashboard/cards", icon: CreditCard, key: "cards" },
  { label: "Activity", href: "/dashboard/activity", icon: TrendingUp, key: "activity" },
  { label: "Notifications", href: "/dashboard/notifications", icon: Bell, key: "notifications" },
  { label: "Support chat", href: "/dashboard/support", icon: MessageCircle, key: "support" },
  { label: "Loans", href: "/dashboard/loans", icon: ArrowDownLeft, key: "loans" },
];

const sectionInfo: Record<DashboardSectionKey, { title: string; description: string }> = {
  accounts: { title: "Accounts", description: "See and manage the accounts associated with your profile." },
  transfers: { title: "Transfers", description: "Send money to another Finorra account and confirm the account holder before authorizing." },
  "bill-payments": { title: "Bill payments", description: "Manage utility and service payments." },
  "buy-data": { title: "Buy data", description: "Mobile top-ups and data bundles." },
  savings: { title: "Savings", description: "Fund savings goals from an account you choose." },
  cards: { title: "Cards", description: "Your payment cards and card controls." },
  activity: { title: "Activity", description: "Review recent activity across your Finorra profile." },
  notifications: { title: "Notifications", description: "Stay up to date on account activity and transaction alerts." },
  support: { title: "Support chat", description: "Contact Finorra support and follow replies in one place." },
  loans: { title: "Loans", description: "Submit and track personal loan requests." },
};

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const result = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(result.error || "Something went wrong. Please try again.");
  return result;
}

export default function DashboardSection({ section }: { section: DashboardSectionKey }) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>([]);
  const [transactions, setTransactions] = useState<CustomerTransaction[]>([]);
  const [profile, setProfile] = useState<DashboardProfile | null>(null);
  const [loadedSection, setLoadedSection] = useState<DashboardSectionKey | null>(null);
  const [pending, setPending] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [accountName, setAccountName] = useState("");
  const [accountType, setAccountType] = useState<Account["type"]>("checking");
  const [loanAmount, setLoanAmount] = useState("");
  const [loanTerm, setLoanTerm] = useState("12");
  const [loanPurpose, setLoanPurpose] = useState("");
  const [errorState, setErrorState] = useState<{
    section: DashboardSectionKey;
    message: string;
  } | null>(null);
  const [copyMessage, setCopyMessage] = useState("");
  const loading = loadedSection !== section;
  const error = errorState?.section === section ? errorState.message : "";

  useEffect(() => {
    let active = true;
    const sectionRequest = section === "activity"
      ? requestJson<{ accounts?: Account[] }>("/api/accounts").then(async (accountsData) => {
          const transactionData = await requestJson<{ transactions?: CustomerTransaction[] }>("/api/transactions");
          return {
            kind: "activity" as const,
            accounts: accountsData.accounts || [],
            transactions: transactionData.transactions || [],
          };
        })
      : section === "accounts" ||
        section === "transfers" ||
        section === "bill-payments" ||
        section === "buy-data" ||
        section === "savings"
        ? requestJson<{ accounts?: Account[] }>("/api/accounts").then((data) => ({
            kind: "accounts" as const,
            data,
          }))
        : section === "loans"
          ? requestJson<{ loans?: Loan[] }>("/api/loans").then((data) => ({
              kind: "loans" as const,
              data,
            }))
            : Promise.resolve({ kind: "none" as const });

    Promise.all([requestJson<DashboardProfile>("/api/me"), sectionRequest])
      .then(([user, result]) => {
        if (!active) return;
        setProfile(user);
        setSavingsGoals(user.savingsGoals || []);
        setErrorState((current) => current?.section === section ? null : current);
        if (result.kind === "accounts") setAccounts(result.data.accounts || []);
        if (result.kind === "loans") setLoans(result.data.loans || []);
        if (result.kind === "activity") {
          setAccounts(result.accounts);
          setTransactions(result.transactions);
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setErrorState({
            section,
            message: requestError instanceof Error ? requestError.message : "Could not load this page.",
          });
        }
      })
      .finally(() => {
        if (active) setLoadedSection(section);
      });
    return () => {
      active = false;
    };
  }, [section]);

  const refreshAccounts = async () => {
    const result = await requestJson<{ accounts: Account[] }>("/api/accounts");
    setAccounts(result.accounts);
  };

  const refreshSavingsData = async () => {
    const [accountData, user] = await Promise.all([
      requestJson<{ accounts: Account[] }>("/api/accounts"),
      requestJson<DashboardProfile>("/api/me"),
    ]);
    setAccounts(accountData.accounts);
    setProfile(user);
    setSavingsGoals(user.savingsGoals || []);
  };

  const copyAccountNumber = async (account: Account) => {
    setCopyMessage("");
    try {
      await navigator.clipboard.writeText(account.accountNumber);
      setCopyMessage(`Account number for ${account.name} copied.`);
    } catch {
      setCopyMessage("Could not copy the account number. Check clipboard permissions.");
    }
  };

  const createAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setErrorState(null);
    try {
      await requestJson("/api/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: accountName, type: accountType }),
      });
      setAccountName("");
      setFormOpen(false);
      await refreshAccounts();
    } catch (requestError) {
      setErrorState({
        section,
        message: requestError instanceof Error ? requestError.message : "Could not create the account.",
      });
    } finally {
      setPending(false);
    }
  };

  const updateAccount = async (accountId: string, action: "make-main" | "delete") => {
    if (action === "delete" && !window.confirm("Remove this zero-balance account?")) return;
    setPending(true);
    setErrorState(null);
    try {
      await requestJson(`/api/accounts/${encodeURIComponent(accountId)}`, {
        method: action === "delete" ? "DELETE" : "PATCH",
        ...(action === "make-main"
          ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) }
          : {}),
      });
      await refreshAccounts();
    } catch (requestError) {
      setErrorState({
        section,
        message: requestError instanceof Error ? requestError.message : "Could not update the account.",
      });
    } finally {
      setPending(false);
    }
  };

  const submitLoan = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setErrorState(null);
    try {
      const result = await requestJson<{ loan: Loan }>("/api/loans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: Number(loanAmount),
          termMonths: Number(loanTerm),
          purpose: loanPurpose,
        }),
      });
      setLoans((current) => [result.loan, ...current]);
      setLoanAmount("");
      setLoanTerm("12");
      setLoanPurpose("");
    } catch (requestError) {
      setErrorState({
        section,
        message: requestError instanceof Error ? requestError.message : "Could not submit the loan request.",
      });
    } finally {
      setPending(false);
    }
  };

  const info = sectionInfo[section];
  const displayName =
    [profile?.firstName, profile?.lastName].filter(Boolean).join(" ") ||
    profile?.email ||
    "Your account";
  const initials =
    [profile?.firstName?.[0], profile?.lastName?.[0]].filter(Boolean).join("").toUpperCase() ||
    "F";

  return (
    <main className={styles.app}>
      <aside className={`${styles.sidebar} ${menuOpen ? styles.sidebarOpen : ""}`}>
        <button
          className={styles.closeMenuButton}
          type="button"
          aria-label="Close navigation"
          onClick={() => setMenuOpen(false)}
        >
          <X size={20} />
        </button>
        <Link className={styles.brand} href="/home" aria-label="Finorra home">
          <span className={styles.brandMark}>f</span><span>finorra</span>
        </Link>
        <div className={styles.profile}>
          <AccountMenu
            email={profile?.email}
            image={profile?.image}
            initials={initials}
            name={displayName}
            variant="sidebar"
          />
        </div>
        <span className={styles.navCaption}>MENU</span>
        <nav id="dashboard-navigation" className={styles.nav} aria-label="Dashboard navigation">
          {navItems.map(({ label, href, icon: Icon, key }) => (
            <Link
              className={`${styles.navItem} ${key === section ? styles.navActive : ""}`}
              key={key}
              href={href}
              aria-current={key === section ? "page" : undefined}
              onClick={() => setMenuOpen(false)}
            >
              <Icon size={18} strokeWidth={1.8} /><span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className={styles.sidebarBottom}>
          <button type="button" className={styles.signOut} onClick={() => signOut({ redirectTo: "/home" })}>
            <LockKeyhole size={16} /> Sign out <ShieldCheck size={16} />
          </button>
        </div>
      </aside>

      <section className={styles.main}>
        <header className={styles.topbar}>
          <button
            className={styles.mobileMenuButton}
            type="button"
            aria-label="Open navigation"
            aria-expanded={menuOpen}
            aria-controls="dashboard-navigation"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
          <div className={styles.breadcrumb}><span>Workspace</span><span>/</span><strong>{info.title}</strong></div>
          <div className={styles.topbarActions}>
            <ThemeToggle />
            <NotificationsMenu />
            <AccountMenu
              email={profile?.email}
              image={profile?.image}
              initials={initials}
              name={displayName}
            />
          </div>
        </header>

        <div className={styles.content}>
          <div className={styles.pageHeading}>
            <div><span className={styles.eyebrow}>FINORRA WORKSPACE</span><h1>{info.title}</h1><p>{info.description}</p></div>
            {section === "accounts" && <button className={styles.primaryButton} type="button" onClick={() => setFormOpen((open) => !open)}><Plus size={16} /> Add account</button>}
          </div>

          {error && <p className={styles.error} role="alert">{error}</p>}
          {copyMessage && <p className={styles.copyMessage} role="status">{copyMessage}</p>}
          {loading ? <p className={styles.status} role="status">Loading {info.title.toLowerCase()}…</p> : null}

          {section === "accounts" && !loading && (
            <>
              {formOpen && (
                <form className={styles.formPanel} onSubmit={createAccount}>
                  <div className={styles.formHeading}><h2>New account</h2><button type="button" className={styles.iconButton} aria-label="Close form" onClick={() => setFormOpen(false)}><X size={17} /></button></div>
                  <label>Account name<input required maxLength={60} value={accountName} onChange={(event) => setAccountName(event.target.value)} placeholder="e.g. Holiday savings" /></label>
                  <label>Account type<select value={accountType} onChange={(event) => setAccountType(event.target.value as Account["type"])}><option value="checking">Checking</option><option value="savings">Savings</option></select></label>
                  <p className={styles.formNote}>New accounts start with a $0.00 balance.</p>
                  <button className={styles.primaryButton} disabled={pending} type="submit">{pending ? "Creating…" : "Create account"}</button>
                </form>
              )}
              <div className={styles.sectionLabel}><h2>Your accounts</h2><span>{accounts.length} {accounts.length === 1 ? "account" : "accounts"}</span></div>
              {accounts.length ? <div className={styles.accountList}>
                {accounts.map((account) => (
                  <article className={styles.accountRow} key={account.id}>
                    <span className={styles.accountIcon}><Wallet size={19} /></span>
                    <div className={styles.accountIdentity}>
                      <div><strong>{account.name}</strong>{account.isMain && <span className={styles.mainBadge}>Main</span>}</div>
                      <div className={styles.accountNumberLine}>
                        <span>{account.type} · {account.accountNumber}</span>
                        <button
                          className={styles.copyNumberButton}
                          type="button"
                          aria-label={`Copy account number for ${account.name}`}
                          title="Copy account number"
                          onClick={() => copyAccountNumber(account)}
                        >
                          <Copy size={14} />
                        </button>
                      </div>
                    </div>
                    <strong className={styles.accountBalance}>{currency.format(Math.max(0, account.balance))}</strong>
                    <div className={styles.accountActions}>
                      {!account.isMain && <button type="button" disabled={pending} onClick={() => updateAccount(account.id, "make-main")}>Make main</button>}
                      <button type="button" disabled={pending || account.balance !== 0} title={account.balance !== 0 ? "An account must have a zero balance before it can be removed." : "Remove account"} onClick={() => updateAccount(account.id, "delete")}>Remove</button>
                    </div>
                  </article>
                ))}
              </div> : <p className={styles.emptyState}>No accounts found.</p>}
              <p className={styles.policyNote}>Accounts with any balance cannot be removed. Balances cannot be set below zero.</p>
            </>
          )}

          {section === "loans" && !loading && (
            <div className={styles.loanLayout}>
              <form className={styles.formPanel} onSubmit={submitLoan}>
                <div className={styles.formHeading}><h2>Request a loan</h2></div>
                <label>Amount<input required type="number" min="1" step="0.01" max="100000000" value={loanAmount} onChange={(event) => setLoanAmount(event.target.value)} placeholder="0.00" /></label>
                <label>Repayment term<select value={loanTerm} onChange={(event) => setLoanTerm(event.target.value)}>{[3, 6, 12, 18, 24, 36, 48, 60].map((months) => <option key={months} value={months}>{months} months</option>)}</select></label>
                <label>What is the loan for?<textarea required minLength={3} maxLength={300} rows={4} value={loanPurpose} onChange={(event) => setLoanPurpose(event.target.value)} placeholder="Briefly describe your purpose" /></label>
                <p className={styles.formNote}>Submitting a request does not guarantee approval or disburse funds.</p>
                <button className={styles.primaryButton} disabled={pending} type="submit">{pending ? "Submitting…" : "Submit request"}</button>
              </form>
              <section className={styles.loanHistory}>
                <div className={styles.sectionLabel}><h2>Loan requests</h2><span>{loans.length}</span></div>
                {loans.length ? loans.map((loan) => (
                  <article className={styles.loanRow} key={loan.id}>
                    <div><strong>{currency.format(loan.amount)}</strong><span>{loan.termMonths} months · {loan.purpose}</span></div>
                    <span className={styles.statusBadge}>{loan.status}</span>
                    <time dateTime={loan.submittedAt}>{new Date(loan.submittedAt).toLocaleDateString()}</time>
                  </article>
                )) : <p className={styles.emptyState}>No loan requests yet.</p>}
              </section>
            </div>
          )}

          {section === "transfers" && !loading && profile && (
            <FinorraTransferForm
              accounts={accounts}
              transactionPinSet={profile.transactionPinSet}
              onTransactionPinSet={() => {
                setProfile((current) => current
                  ? { ...current, transactionPinSet: true }
                  : current);
              }}
              onTransferComplete={() => {
                void refreshAccounts().catch((requestError: unknown) => {
                  setErrorState({
                    section,
                    message: requestError instanceof Error
                      ? requestError.message
                      : "Transfer completed, but balances could not be refreshed.",
                  });
                });
              }}
            />
          )}

          {(section === "bill-payments" || section === "buy-data") && !loading && profile && (
            <CustomerTransactionForm
              accounts={accounts}
              transactionPinSet={profile.transactionPinSet}
              type={section === "bill-payments" ? "bill_payment" : "data_purchase"}
              onTransactionComplete={() => {
                void refreshAccounts().catch((requestError: unknown) => {
                  setErrorState({
                    section,
                    message: requestError instanceof Error
                      ? requestError.message
                      : "Transaction completed, but balances could not be refreshed.",
                  });
                });
              }}
            />
          )}

          {section === "savings" && !loading && (
            <section className={styles.listPanel}>
              <div className={styles.sectionLabel}>
                <h2>Savings goals</h2>
                <span>{savingsGoals.length}</span>
              </div>
              {savingsGoals.length ? savingsGoals.map((goal: SavingsGoal) => (
                <article className={styles.transferPanel} key={goal.id}>
                  <div className={styles.transferHeading}>
                    <div>
                      <h2>{goal.name}</h2>
                      <p>{goal.reason}</p>
                      <p>{currency.format(goal.savedAmount)} saved of {currency.format(goal.targetAmount)}</p>
                    </div>
                    <PiggyBank aria-hidden="true" size={22} />
                  </div>
                  <SavingsContributionForm
                    accounts={accounts}
                    goal={goal}
                    transactionPinSet={Boolean(profile?.transactionPinSet)}
                    onTransactionComplete={() => {
                      void refreshSavingsData().catch((requestError: unknown) => {
                        setErrorState({
                          section,
                          message: requestError instanceof Error
                            ? requestError.message
                            : "Contribution completed, but savings data could not be refreshed.",
                        });
                      });
                    }}
                  />
                </article>
              )) : (
                <p className={styles.emptyState}>You have no savings goals yet. Create one from the Overview quick actions.</p>
              )}
              <p className={styles.formNote}>Contributions debit the selected account and appear in transaction history and notifications.</p>
            </section>
          )}

          {section === "activity" && !loading && (
            <section className={styles.listPanel}>
              <div className={styles.sectionLabel}>
                <h2>Transaction history</h2>
                <span>{transactions.length} recent</span>
              </div>
              {transactions.length ? transactions.map((transaction) => (
                <article className={styles.simpleRow} key={transaction.id}>
                  <div>
                    <strong>{transaction.title}</strong>
                    <span>{transaction.detail} · account ending {transaction.accountLastFour}</span>
                    <small>{new Date(transaction.createdAt).toLocaleString()} · Ref {transaction.reference}</small>
                  </div>
                  <strong>
                    {transaction.direction === "debit" ? "−" : "+"}
                    {currency.format(transaction.amountMinor / 100)}
                  </strong>
                </article>
              )) : <p className={styles.emptyState}>Your completed transactions will appear here.</p>}
            </section>
          )}
          {section === "notifications" && !loading && <NotificationsPage />}
          {section === "support" && !loading && <CustomerSupportChat />}
          {section === "cards" && !loading && <section className={styles.emptyPanel}><CreditCard size={22} /><h2>Cards are not available yet</h2><p>There are no active payment cards associated with your profile.</p></section>}
        </div>
      </section>
    </main>
  );
}