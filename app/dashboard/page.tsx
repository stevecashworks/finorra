"use client";

import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Cable,
  Check,
  ChevronDown,
  CircleHelp,
  Copy,
  CreditCard,
  Download,
  Ellipsis,
  Home,
  LayoutDashboard,
  LockKeyhole,
  Menu,
  MessageCircle,
  MoreHorizontal,
  PiggyBank,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  TrendingUp,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import Link from "next/link";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
} from "recharts";
import { signOut } from "next-auth/react";
import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import AccountMenu from "@/components/account-menu";
import NotificationsMenu from "@/components/notifications-menu";
import ThemeToggle from "@/components/theme-toggle";
import type { BudgetItem, DashboardProfile, SavingsGoal, SavingFrequency } from "@/types/dashboard";
import styles from "./page.module.css";

type Action = "transfer" | "bill" | "data" | "savings" | "budget";
type Transaction = {
  id: string;
  title: string;
  detail: string;
  category: string;
  date: string;
  amount: number;
  kind: "income" | "expense" | "saving";
};

const dataPlans = [
  { name: "1 GB", detail: "Valid for 7 days", price: 8 },
  { name: "5 GB", detail: "Valid for 30 days", price: 18 },
  { name: "10 GB", detail: "Valid for 30 days", price: 28 },
];

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

const actionContent: Record<Action, { title: string; description: string }> = {
  transfer: { title: "Send money", description: "Move money securely, right away." },
  bill: { title: "Pay a bill", description: "Take care of a utility bill in a few taps." },
  data: { title: "Buy mobile data", description: "Top up any mobile number instantly." },
  savings: { title: "Create a savings goal", description: "Give your savings a name, purpose, and plan." },
  budget: { title: "Create a budget item", description: "Set a monthly limit for a spending category." },
};

function TransactionIcon({ transaction }: { transaction: Transaction }) {
  const Icon =
    transaction.kind === "income"
      ? ArrowDownLeft
      : transaction.kind === "saving"
        ? PiggyBank
        : transaction.category === "Transfer"
          ? ArrowUpRight
          : transaction.category === "Mobile"
            ? Smartphone
            : transaction.category === "Utilities"
              ? Zap
              : Wallet;

  return <Icon size={18} aria-hidden="true" />;
}

function BudgetIcon({ category }: { category: string }) {
  const Icon = category === "Housing" ? Home : category === "Bills & utilities" ? Cable : Wallet;
  return <Icon size={15} aria-hidden="true" />;
}

export default function DashboardPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<DashboardProfile | null>(null);
  const [mainAccountNumber, setMainAccountNumber] = useState("");
  const [profileError, setProfileError] = useState("");
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [historyError, setHistoryError] = useState("");
  const activeNav = "Overview";
  const [action, setAction] = useState<Action | null>(null);
  const [actionPending, setActionPending] = useState(false);
  const [amount, setAmount] = useState("");
  const [service, setService] = useState("Electricity");
  const [reference, setReference] = useState("");
  const [phone, setPhone] = useState("");
  const [plan, setPlan] = useState(1);
  const [goalName, setGoalName] = useState("");
  const [goalReason, setGoalReason] = useState("");
  const [goalTarget, setGoalTarget] = useState("");
  const [goalInitialContribution, setGoalInitialContribution] = useState("0");
  const [goalFrequency, setGoalFrequency] = useState<SavingFrequency>("manual");
  const [goalContribution, setGoalContribution] = useState("");
  const [budgetName, setBudgetName] = useState("");
  const [budgetCategory, setBudgetCategory] = useState("Housing");
  const [budgetLimit, setBudgetLimit] = useState("");
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [today, setToday] = useState("");

  useEffect(() => {
    let active = true;

    fetch("/api/me")
      .then(async (response) => {
        const result = (await response.json()) as DashboardProfile & { error?: string };
        if (!response.ok) {
          throw new Error(result.error || "Could not load your account.");
        }
        return result;
      })
      .then((user) => {
        if (active) setProfile(user);
      })
      .catch((requestError: unknown) => {
        if (!active) return;
        setProfileError(
          requestError instanceof Error
            ? requestError.message
            : "Could not load your account. Please try again.",
        );
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    fetch("/api/accounts")
      .then(async (response) => {
        const result = (await response.json()) as {
          accounts?: { accountNumber: string; isMain: boolean }[];
          error?: string;
        };
        if (!response.ok) throw new Error(result.error || "Could not load your main account.");
        return result;
      })
      .then((result) => {
        if (active) setMainAccountNumber(result.accounts?.find((account) => account.isMain)?.accountNumber || "");
      })
      .catch(() => {
        if (active) setMainAccountNumber("");
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    fetch("/api/transactions", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as {
          transactions?: {
            id: string;
            title: string;
            detail: string;
            category: string;
            amountMinor: number;
            direction: "debit" | "credit";
            createdAt: string;
          }[];
          error?: string;
        };
        if (!response.ok) throw new Error(result.error || "Could not load transaction history.");
        return result;
      })
      .then((result) => {
        if (!active) return;
        setTransactions((result.transactions || []).map((transaction) => ({
          id: transaction.id,
          title: transaction.title,
          detail: transaction.detail,
          category: transaction.category,
          date: new Intl.DateTimeFormat("en-US", {
            month: "short",
            day: "numeric",
          }).format(new Date(transaction.createdAt)),
          amount: (transaction.direction === "credit" ? 1 : -1) * transaction.amountMinor / 100,
          kind: transaction.direction === "credit" ? "income" : "expense",
        })));
        setHistoryError("");
      })
      .catch((requestError: unknown) => {
        if (!active) return;
        setHistoryError(
          requestError instanceof Error
            ? requestError.message
            : "Could not load transaction history.",
        );
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setToday(
        new Intl.DateTimeFormat("en-US", {
          weekday: "long",
          month: "long",
          day: "numeric",
          year: "numeric",
        }).format(new Date()),
      );
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, []);

  const firstName = profile?.firstName || "";
  const lastName = profile?.lastName || "";
  const displayName = [firstName, lastName].filter(Boolean).join(" ") || profile?.email || "Your account";
  const accountNumber = mainAccountNumber || profile?.accountNumber || "";
  const balance = profile?.balance ?? null;
  const savingsGoals = profile?.savingsGoals || [];
  const budgetItems = profile?.budgetItems || [];
  const savedAmount = savingsGoals.reduce((total, goal) => total + goal.savedAmount, 0);
  const totalBudget = budgetItems.reduce((total, item) => total + item.monthlyLimit, 0);
  const applicationStatus = profile?.applicationStatus
    ? profile.applicationStatus.replace(/\b\w/g, (letter) => letter.toUpperCase())
    : "Not available";
  const visibleTransactions = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return transactions.filter((transaction) =>
      `${transaction.title} ${transaction.detail} ${transaction.category}`.toLowerCase().includes(needle),
    );
  }, [query, transactions]);

  const openAction = (nextAction: Action) => {
    setAction(nextAction);
    setAmount("");
    setReference("");
    setPhone("");
    setService("Electricity");
    setPlan(1);
    setGoalName("");
    setGoalReason("");
    setGoalTarget("");
    setGoalInitialContribution("0");
    setGoalFrequency("manual");
    setGoalContribution("");
    setBudgetName("");
    setBudgetCategory("Housing");
    setBudgetLimit("");
    setNotice("");
  };

  const closeAction = () => setAction(null);

  const submitAction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!action || actionPending) return;

    if (action === "transfer") {
      router.push("/dashboard/transfers");
      return;
    }
    if (action === "bill") {
      router.push("/dashboard/bill-payments");
      return;
    }
    if (action === "data") {
      router.push("/dashboard/buy-data");
      return;
    }
    if (!profile) {
      setNotice(profileError || "Your account is still loading. Please try again in a moment.");
      return;
    }

    setActionPending(true);
    setNotice("");
    try {
      const isSavingsGoal = action === "savings";
      const response = await fetch(
        isSavingsGoal ? "/api/savings-goals" : "/api/budget-items",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            isSavingsGoal
              ? {
                  name: goalName,
                  reason: goalReason,
                  targetAmount: Number(goalTarget),
                  plannedInitialContribution: Number(goalInitialContribution),
                  frequency: goalFrequency,
                  plannedContributionAmount:
                    goalFrequency === "manual" ? 0 : Number(goalContribution),
                }
              : {
                  name: budgetName,
                  category: budgetCategory,
                  monthlyLimit: Number(budgetLimit),
                },
          ),
        },
      );
      const result = (await response.json()) as {
        error?: string;
        savingsGoal?: SavingsGoal;
        budgetItem?: BudgetItem;
      };
      if (!response.ok) {
        throw new Error(result.error || "Could not save your details.");
      }

      if (isSavingsGoal && result.savingsGoal) {
        const savedGoal = result.savingsGoal;
        setProfile((current) =>
          current
            ? { ...current, savingsGoals: [...current.savingsGoals, savedGoal] }
            : current,
        );
        setNotice("Savings goal created. Your selected rule is saved as a plan; no money was moved.");
      } else if (!isSavingsGoal && result.budgetItem) {
        const savedBudget = result.budgetItem;
        setProfile((current) =>
          current
            ? { ...current, budgetItems: [...current.budgetItems, savedBudget] }
            : current,
        );
        setNotice("Budget item created.");
      } else {
        throw new Error("The server did not return the saved item.");
      }

      setAction(null);
    } catch (error) {
      console.error("Saving dashboard item failed", error);
      setNotice(error instanceof Error ? error.message : "Could not save your details.");
    } finally {
      setActionPending(false);
    }
  };

  const showNotice = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3800);
  };

  const copyMainAccountNumber = async () => {
    if (!accountNumber) return;
    try {
      await navigator.clipboard.writeText(accountNumber);
      showNotice("Main account number copied.");
    } catch {
      showNotice("Could not copy the account number. Check clipboard permissions.");
    }
  };

  const navItems: { label: string; icon: typeof LayoutDashboard; href: string }[] = [
    { label: "Overview", icon: LayoutDashboard, href: "/dashboard" },
    { label: "Accounts", icon: Wallet, href: "/dashboard/accounts" },
    { label: "Transfers", icon: ArrowUpRight, href: "/dashboard/transfers" },
    { label: "Bill payments", icon: Zap, href: "/dashboard/bill-payments" },
    { label: "Buy data", icon: Smartphone, href: "/dashboard/buy-data" },
    { label: "Savings", icon: PiggyBank, href: "/dashboard/savings" },
    { label: "Cards", icon: CreditCard, href: "/dashboard/cards" },
    { label: "Activity", icon: TrendingUp, href: "/dashboard/activity" },
    { label: "Notifications", icon: Bell, href: "/dashboard/notifications" },
    { label: "Support chat", icon: MessageCircle, href: "/dashboard/support" },
    { label: "Loans", icon: CreditCard, href: "/dashboard/loans" },
  ];

  const initials = `${firstName[0] || ""}${lastName[0] || ""}`.toUpperCase();
  const accountSuffix = accountNumber || "Account pending";
  const checkingAccount = accountNumber || "Account number pending";

  return (
    <main className={styles.app}>
      <aside className={`${styles.sidebar} ${menuOpen ? styles.sidebarOpen : ""}`}>
        <a className={styles.brand} href="/home" aria-label="Finorra home">
          <span className={styles.brandMark}>f</span>
          <span>finorra</span>
        </a>

        <div className={styles.profile}>
          <AccountMenu
            email={profile?.email}
            image={profile?.image}
            initials={initials}
            name={profile ? displayName : "Loading account"}
            variant="sidebar"
          />
        </div>

        <span className={styles.navCaption}>MENU</span>
        <nav className={styles.nav} aria-label="Dashboard navigation">
          {navItems.map(({ label, icon: Icon, href }) => (
            <Link
              className={`${styles.navItem} ${activeNav === label ? styles.navActive : ""}`}
              key={label}
              href={href}
              aria-current={activeNav === label ? "page" : undefined}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
              {label === "Bill payments" && <span className={styles.navDot} />}
            </Link>
          ))}
        </nav>

        <div className={styles.sidebarBottom}>
          <div className={styles.helpCard}>
            <div className={styles.helpIcon}><CircleHelp size={18} /></div>
            <strong>Need a hand?</strong>
            <p>Our team is here whenever you need us.</p>
            <button type="button" onClick={() => showNotice("A Finorra support specialist is ready to help.")}>
              Get support <ArrowRight size={14} />
            </button>
          </div>
          <button
            type="button"
            className={styles.signOut}
            onClick={() => signOut({ redirectTo: "/home" })}
          >
            <LockKeyhole size={16} /> Sign out
            <ShieldCheck className={styles.secureIcon} size={16} />
          </button>
        </div>
      </aside>

      <section className={styles.main}>
        <header className={styles.topbar}>
          <button
            className={styles.mobileMenuButton}
            type="button"
            aria-label="Open navigation"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
          <div className={styles.breadcrumb}>
            <span>Workspace</span>
            <span className={styles.breadcrumbSlash}>/</span>
            <strong>{activeNav}</strong>
          </div>
          <div className={styles.topbarRight}>
            <span className={styles.today}>{today}</span>
            <button
              type="button"
              className={styles.iconButton}
              aria-label="Search transactions"
              onClick={() => document.getElementById("transaction-search")?.focus()}
            >
              <Search size={18} />
            </button>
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
          <div className={styles.welcomeRow}>
            <div>
              <div className={styles.welcomeEyebrow}><Sparkles size={14} /> YOUR MONEY, IN A GOOD PLACE</div>
              <h1>Good morning, {firstName || "there"} <span>✦</span></h1>
              <p>
                {profileError || (profile
                  ? `Account status: ${applicationStatus}.`
                  : "Loading your account details…")}
              </p>
            </div>
            <button
              type="button"
              className={styles.statementButton}
              onClick={() => showNotice("Statements are not available yet.")}
            >
              <Download size={16} /> Statements
            </button>
          </div>

          <section className={styles.balanceGrid} id="accounts" aria-label="Account balances">
            <article className={styles.balanceCard}>
              <div className={styles.balanceCardTop}>
                <span className={styles.balanceLabel}>Total balance</span>
                <button
                  type="button"
                  className={styles.cardMenu}
                  aria-label="Account options"
                  onClick={() => showNotice("Balance information is not available yet.")}
                >
                  <Ellipsis size={20} />
                </button>
              </div>
              <strong className={styles.totalBalance}>
                {profile ? currency.format((balance ?? 0) + savedAmount) : "—"}
              </strong>
              <div className={styles.balanceFoot}>
                <span>Current account balance</span>
                <span className={styles.accountCopyGroup}>
                  <span className={styles.balanceAccount}>{accountSuffix}</span>
                  <button
                    type="button"
                    className={styles.copyAccountButton}
                    aria-label="Copy main account number"
                    title="Copy main account number"
                    disabled={!accountNumber}
                    onClick={copyMainAccountNumber}
                  >
                    <Copy size={13} />
                  </button>
                </span>
              </div>
              <div className={styles.balanceDecor}><span /><span /><span /></div>
            </article>

            <article className={`${styles.accountCard} ${styles.checkingCard}`}>
              <div className={styles.accountCardHead}>
                <span className={`${styles.accountIcon} ${styles.checkingIcon}`}><Wallet size={18} /></span>
                <button
                  type="button"
                  aria-label="Checking account options"
                  onClick={() => showNotice("Checking account details are not available yet.")}
                >
                  <MoreHorizontal size={19} />
                </button>
              </div>
              <span className={styles.accountName}>Everyday checking</span>
              <strong>{profile ? currency.format(balance ?? 0) : "—"}</strong>
              <span className={styles.accountNumber}>{checkingAccount}</span>
            </article>

            <article className={`${styles.accountCard} ${styles.savingsCard}`} id="savings-card">
              <div className={styles.accountCardHead}>
                <span className={`${styles.accountIcon} ${styles.savingsIcon}`}><PiggyBank size={18} /></span>
                <button
                  type="button"
                  aria-label="Savings account options"
                  onClick={() => openAction("savings")}
                >
                  <MoreHorizontal size={19} />
                </button>
              </div>
              <span className={styles.accountName}>Savings goals</span>
              <strong>{currency.format(savedAmount)}</strong>
              <span className={styles.savingsRate}>
                <Sparkles size={12} /> {savingsGoals.length} {savingsGoals.length === 1 ? "goal" : "goals"}
              </span>
            </article>
          </section>

          <section className={styles.quickSection} aria-label="Quick actions">
            <div className={styles.sectionHeading}>
              <div><h2>Quick actions</h2><p>Get things done in a tap.</p></div>
            </div>
            <div className={styles.quickGrid}>
              <Link className={styles.quickAction} href="/dashboard/transfers">
                <span className={`${styles.quickIcon} ${styles.transferQuick}`}><ArrowUpRight size={19} /></span>
                <span><strong>Send money</strong><small>Transfer instantly</small></span>
                <ArrowRight className={styles.quickArrow} size={16} />
              </Link>
              <Link className={styles.quickAction} href="/dashboard/bill-payments">
                <span className={`${styles.quickIcon} ${styles.billQuick}`}><Zap size={19} /></span>
                <span><strong>Pay a bill</strong><small>Internal payment record</small></span>
                <ArrowRight className={styles.quickArrow} size={16} />
              </Link>
              <Link className={styles.quickAction} href="/dashboard/buy-data">
                <span className={`${styles.quickIcon} ${styles.dataQuick}`}><Smartphone size={19} /></span>
                <span><strong>Buy data</strong><small>Internal purchase record</small></span>
                <ArrowRight className={styles.quickArrow} size={16} />
              </Link>
              <button type="button" className={styles.quickAction} onClick={() => openAction("savings")}>
                <span className={`${styles.quickIcon} ${styles.saveQuick}`}><PiggyBank size={19} /></span>
                <span><strong>Save money</strong><small>Build your goals</small></span>
                <ArrowRight className={styles.quickArrow} size={16} />
              </button>
            </div>
          </section>

          <section className={styles.transactionsPanel} id="savings-goals">
            <div className={styles.transactionsHeading}>
              <div>
                <h2>Savings goals</h2>
                <p>Your goals, reasons, and contribution plans.</p>
              </div>
              <button
                type="button"
                className={styles.seeAllButton}
                onClick={() => openAction("savings")}
              >
                Add a saving <ArrowRight size={15} />
              </button>
            </div>
            <div className={styles.transactionList}>
              {savingsGoals.length ? savingsGoals.map((goal) => (
                <article className={styles.transactionRow} key={goal.id}>
                  <span className={`${styles.transactionIcon} ${styles.savingTransactionIcon}`}>
                    <PiggyBank size={18} aria-hidden="true" />
                  </span>
                  <span className={styles.transactionInfo}>
                    <strong>{goal.name}</strong>
                    <small>
                      {goal.reason} · {goal.frequency === "manual" ? "Manual" : goal.frequency === "biweekly" ? "Every two weeks" : `${goal.frequency[0].toUpperCase()}${goal.frequency.slice(1)} plan`}
                    </small>
                  </span>
                  <span className={styles.transactionCategory}>
                    Planned start: {currency.format(goal.plannedInitialContribution)}
                  </span>
                  <span className={styles.transactionDate}>
                    {goal.frequency === "manual" ? "Manual contributions" : `${currency.format(goal.plannedContributionAmount)} per period`}
                  </span>
                  <strong className={styles.transactionAmount}>
                    {currency.format(goal.savedAmount)} / {currency.format(goal.targetAmount)}
                  </strong>
                </article>
              )) : (
                <p className={styles.emptyState}>
                  No savings goals yet. Create one to set a target and choose a contribution plan.
                </p>
              )}
            </div>
          </section>

          <div className={styles.insightsGrid}>
            <section className={styles.spendingPanel}>
              <div className={styles.panelHeading}>
                <div><h2>Spending overview</h2><p>Your activity this week</p></div>
                <button
                  type="button"
                  className={styles.periodButton}
                  onClick={() => showNotice("Spending data is not available yet.")}
                >
                  This week <ChevronDown size={14} />
                </button>
              </div>
              <div className={styles.spendSummary}>
                <strong>—</strong>
                <small>Spending data unavailable</small>
              </div>
              <div className={styles.chart} role="img" aria-label="No spending data is available">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={[]} margin={{ top: 12, right: 4, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="spendingFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#0d886b" stopOpacity={0.2} />
                        <stop offset="100%" stopColor="#0d886b" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="#edf1f0" strokeDasharray="3 5" />
                    <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "#98a39f", fontSize: 11 }} dy={10} />
                    <Tooltip
                      formatter={(value) => [currency.format(Number(value)), "Spent"]}
                      contentStyle={{ border: "1px solid #e8eeeb", borderRadius: 12, background: "#fff", fontSize: 12 }}
                    />
                    <Area type="monotone" dataKey="amount" stroke="#13866b" strokeWidth={2.5} fill="url(#spendingFill)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <div className={styles.chartLegend}>
                <span /> Daily spending <span className={styles.chartRange}>No activity data yet</span>
              </div>
            </section>

            <section className={styles.budgetPanel}>
              <div className={styles.panelHeading}>
                <div><h2>Monthly budget</h2><p>Your monthly spending plan.</p></div>
                <button
                  type="button"
                  className={styles.moreButton}
                  aria-label="Budget options"
                  onClick={() => openAction("budget")}
                >
                  <MoreHorizontal size={20} />
                </button>
              </div>
              <div className={styles.budgetTotal}>
                <strong>{profile ? currency.format(totalBudget) : "—"}</strong>
                <span>monthly limits</span>
              </div>
              <div className={styles.budgetProgress} role="img" aria-label="Budget spending is not connected to transaction activity">
                <span style={{ width: 0 }} />
              </div>
              <div className={styles.budgetRemaining}>
                <span><span className={styles.greenDot} /> Spending totals are not available yet</span>
                <strong>{budgetItems.length} {budgetItems.length === 1 ? "item" : "items"}</strong>
              </div>
              <div className={styles.budgetDivider} />
              <div className={styles.budgetCategories}>
                {budgetItems.length ? budgetItems.map((item) => (
                  <div key={item.id}>
                    <span className={`${styles.categoryIcon} ${item.category === "Housing" ? styles.categoryHome : item.category === "Food & dining" ? styles.categoryFood : styles.categoryBills}`}>
                      <BudgetIcon category={item.category} />
                    </span>
                    <span className={styles.categoryName}>{item.name} · {item.category}</span>
                    <span className={styles.categoryAmount}>{currency.format(item.monthlyLimit)}</span>
                  </div>
                )) : (
                  <p className={styles.emptyState}>
                    No budget items yet.{" "}
                    <button
                      type="button"
                      className={styles.seeAllButton}
                      onClick={() => openAction("budget")}
                    >
                      Create a budget
                    </button>
                  </p>
                )}
              </div>
            </section>
          </div>

          <section className={styles.transactionsPanel} id="transactions">
            <div className={styles.transactionsHeading}>
              <div><h2>Recent transactions</h2><p>Recent activity associated with your account.</p></div>
              <div className={styles.transactionControls}>
                <label className={styles.searchBox}>
                  <Search size={15} />
                  <input
                    id="transaction-search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search activity"
                    aria-label="Search transaction history"
                  />
                </label>
                <Link
                  className={styles.seeAllButton}
                  href="/dashboard/activity"
                  onClick={() => setQuery("")}
                >
                  See all <ArrowRight size={15} />
                </Link>
              </div>
            </div>
            <div className={styles.transactionList}>
              {historyError ? (
                <p className={styles.emptyState} role="alert">{historyError}</p>
              ) : visibleTransactions.length ? visibleTransactions.slice(0, 6).map((transaction) => (
                <article className={styles.transactionRow} key={transaction.id}>
                  <span className={`${styles.transactionIcon} ${transaction.kind === "income" ? styles.incomeIcon : transaction.kind === "saving" ? styles.savingTransactionIcon : ""}`}>
                    <TransactionIcon transaction={transaction} />
                  </span>
                  <span className={styles.transactionInfo}><strong>{transaction.title}</strong><small>{transaction.detail}</small></span>
                  <span className={styles.transactionCategory}>{transaction.category}</span>
                  <span className={styles.transactionDate}>{transaction.date}</span>
                  <strong className={`${styles.transactionAmount} ${transaction.kind === "income" ? styles.positiveAmount : ""}`}>
                    {transaction.amount > 0 ? "+" : "−"}{currency.format(Math.abs(transaction.amount))}
                  </strong>
                </article>
              )) : (
                <p className={styles.emptyState}>
                  {query ? `No transactions match “${query}”.` : "No account activity is available yet."}
                </p>
              )}
            </div>
          </section>

          <footer className={styles.footer}>
            <ShieldCheck size={14} /> Your account details are protected with secure sign-in.
            <span>Member FDIC · Terms &amp; conditions</span>
          </footer>
        </div>
      </section>

      {action && (
        <div className={styles.modalBackdrop} onMouseDown={(event) => { if (event.target === event.currentTarget) closeAction(); }}>
          <section className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <div className={styles.modalHeader}>
              <div>
                <span className={styles.modalIcon}>
                  {action === "transfer" ? <ArrowUpRight size={20} /> : action === "bill" ? <Zap size={20} /> : action === "data" ? <Smartphone size={20} /> : action === "budget" ? <Wallet size={20} /> : <PiggyBank size={20} />}
                </span>
                <h2 id="modal-title">{actionContent[action].title}</h2>
                <p>{actionContent[action].description}</p>
              </div>
              <button type="button" className={styles.modalClose} onClick={closeAction} aria-label="Close">
                <X size={19} />
              </button>
            </div>
            <form onSubmit={submitAction} className={styles.actionForm}>
              {action === "transfer" && (
                <div className={styles.recipientHint}>
                  <span className={styles.recipientAvatar}>?</span>
                  <span><strong>Saved beneficiaries</strong><small>Choose a saved recipient on the transfer page.</small></span>
                  <button type="button" onClick={() => router.push("/dashboard/transfers")}>Choose</button>
                </div>
              )}
              {action === "bill" && (
                <>
                  <label className={styles.fieldLabel}>
                    Bill type
                    <select value={service} onChange={(event) => setService(event.target.value)}>
                      <option>Electricity</option><option>Water</option><option>Gas</option><option>Internet</option>
                    </select>
                  </label>
                  <label className={styles.fieldLabel}>
                    Account or meter number
                    <input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Enter the number on your bill" />
                  </label>
                  <div className={styles.utilityNote}><Zap size={15} /> This records an internal Finorra transaction; no external provider is contacted.</div>
                </>
              )}
              {action === "data" && (
                <>
                  <label className={styles.fieldLabel}>
                    Mobile number
                    <input inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="10-digit mobile number" />
                  </label>
                  <span className={styles.fieldLabel}>Choose a data plan</span>
                  <div className={styles.planGrid}>
                    {dataPlans.map((item, index) => (
                      <button
                        type="button"
                        key={item.name}
                        className={`${styles.planOption} ${plan === index ? styles.planSelected : ""}`}
                        onClick={() => setPlan(index)}
                      >
                        <span className={styles.planCheck}>{plan === index && <Check size={12} />}</span>
                        <strong>{item.name}</strong><small>{item.detail}</small><b>{currency.format(item.price)}</b>
                      </button>
                    ))}
                  </div>
                </>
              )}
              {action === "savings" && (
                <>
                  <label className={styles.fieldLabel}>
                    Saving name
                    <input autoFocus value={goalName} onChange={(event) => setGoalName(event.target.value)} placeholder="e.g. Emergency fund" maxLength={80} required />
                  </label>
                  <label className={styles.fieldLabel}>
                    Reason for saving
                    <input value={goalReason} onChange={(event) => setGoalReason(event.target.value)} placeholder="What are you saving for?" maxLength={300} required />
                  </label>
                  <label className={styles.fieldLabel}>
                    Target amount
                    <span className={styles.amountInput}>
                      <span>$</span>
                      <input inputMode="decimal" type="number" min="0.01" max="100000000" step="0.01" value={goalTarget} onChange={(event) => setGoalTarget(event.target.value)} placeholder="0.00" required />
                    </span>
                  </label>
                  <label className={styles.fieldLabel}>
                    Planned initial contribution
                    <span className={styles.amountInput}>
                      <span>$</span>
                      <input inputMode="decimal" type="number" min="0" max={goalTarget || "100000000"} step="0.01" value={goalInitialContribution} onChange={(event) => setGoalInitialContribution(event.target.value)} required />
                    </span>
                  </label>
                  <label className={styles.fieldLabel}>
                    Saving rule
                    <select value={goalFrequency} onChange={(event) => setGoalFrequency(event.target.value as SavingFrequency)}>
                      <option value="manual">Manual contributions</option>
                      <option value="weekly">Weekly plan</option>
                      <option value="biweekly">Every two weeks</option>
                      <option value="monthly">Monthly plan</option>
                    </select>
                  </label>
                  {goalFrequency !== "manual" && (
                    <label className={styles.fieldLabel}>
                      Planned contribution per period
                      <span className={styles.amountInput}>
                        <span>$</span>
                        <input inputMode="decimal" type="number" min="0.01" max="100000000" step="0.01" value={goalContribution} onChange={(event) => setGoalContribution(event.target.value)} placeholder="0.00" required />
                      </span>
                    </label>
                  )}
                  <div className={styles.utilityNote}>
                    <PiggyBank size={15} /> Planned amounts set a schedule only. Fund the goal from Savings using a PIN when ready.
                  </div>
                </>
              )}
              {action === "budget" && (
                <>
                  <label className={styles.fieldLabel}>
                    Budget name
                    <input autoFocus value={budgetName} onChange={(event) => setBudgetName(event.target.value)} placeholder="e.g. Monthly groceries" maxLength={80} required />
                  </label>
                  <label className={styles.fieldLabel}>
                    Category
                    <select value={budgetCategory} onChange={(event) => setBudgetCategory(event.target.value)}>
                      <option>Housing</option>
                      <option>Food &amp; dining</option>
                      <option>Transportation</option>
                      <option>Bills &amp; utilities</option>
                      <option>Health</option>
                      <option>Shopping</option>
                      <option>Entertainment</option>
                      <option>Other</option>
                    </select>
                  </label>
                  <label className={styles.fieldLabel}>
                    Monthly limit
                    <span className={styles.amountInput}>
                      <span>$</span>
                      <input inputMode="decimal" type="number" min="0.01" max="100000000" step="0.01" value={budgetLimit} onChange={(event) => setBudgetLimit(event.target.value)} placeholder="0.00" required />
                    </span>
                  </label>
                  <div className={styles.utilityNote}>
                    <Wallet size={15} /> Budgets are saved to your account. Spending totals appear when transaction data is available.
                  </div>
                </>
              )}
              {action !== "data" && action !== "savings" && action !== "budget" && (
                <label className={styles.fieldLabel}>
                  Amount
                  <span className={styles.amountInput}>
                    <span>$</span>
                    <input
                      autoFocus={action !== "transfer"}
                      inputMode="decimal"
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={amount}
                      onChange={(event) => setAmount(event.target.value)}
                      placeholder="0.00"
                      required
                    />
                  </span>
                </label>
              )}
              {(action === "transfer" || action === "bill" || action === "data") && (
                <div className={styles.paymentFrom}>
                  <span>Paying from</span>
                  <strong><Wallet size={15} /> Your account <span>{accountSuffix}</span></strong>
                  <small>Available balance: {profile ? currency.format(balance ?? 0) : "—"}</small>
                </div>
              )}
              {notice && <p className={styles.formNotice} role="alert">{notice}</p>}
              <button type="submit" className={styles.submitButton} disabled={actionPending}>
                {actionPending
                  ? "Saving…"
                  : action === "transfer"
                    ? "Send money"
                    : action === "bill"
                      ? "Pay bill"
                      : action === "data"
                        ? `Buy ${dataPlans[plan].name} · ${currency.format(dataPlans[plan].price)}`
                        : action === "savings"
                          ? "Create savings goal"
                          : action === "budget"
                            ? "Create budget item"
                            : "Save"}
                <ArrowRight size={17} />
              </button>
              <p className={styles.modalSecurity}>
                <ShieldCheck size={14} />
                {action === "savings" || action === "budget"
                  ? "Your plans are securely saved to your account."
                  : "Payments are recorded in Finorra's internal ledger. No external provider is contacted."}
              </p>
            </form>
          </section>
        </div>
      )}

      {notice && !action && (
        <div className={styles.toast} role="status">
          <span><Check size={14} /></span>{notice}
          <button type="button" onClick={() => setNotice("")} aria-label="Dismiss notification"><X size={15} /></button>
        </div>
      )}
    </main>
  );
}
