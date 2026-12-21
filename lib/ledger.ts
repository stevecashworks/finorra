import { randomUUID } from "node:crypto";

export type LedgerSide = "debit" | "credit";

export type LedgerEntry = {
  accountId: string;
  accountKind:
    | "customer_liability"
    | "opening_balance_clearing"
    | "balance_adjustment_clearing"
    | "customer_transaction_clearing"
    | "customer_savings_goal";
  side: LedgerSide;
  amountMinor: number;
};

export type LedgerJournal = {
  id: string;
  reference: string;
  kind: "opening_balance" | "balance_adjustment" | "transfer" | "customer_transaction";
  transactionType?: CustomerTransactionType;
  description?: string;
  requestFingerprint?: string;
  status: "posted";
  currency: "USD";
  idempotencyKey: string;
  accountId: string;
  sourceAccountId?: string;
  destinationAccountId?: string;
  amountMinor: number;
  operation?: "credit" | "debit" | "set_balance";
  requestedAmountMinor?: number;
  actorEmail: string;
  reason: string;
  entries: LedgerEntry[];
  createdAt: Date;
};

export type BalanceAdjustmentOperation = "credit" | "debit" | "set_balance";
export type CustomerTransactionType = "bill_payment" | "data_purchase" | "savings_contribution";

export function toMinorUnits(value: unknown, label = "Amount"): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(`${label} must be a finite, non-negative number.`);
  }

  const minorUnits = Math.round(value * 100);
  if (
    !Number.isSafeInteger(minorUnits) ||
    Math.abs(value * 100 - minorUnits) > 1e-7
  ) {
    throw new Error(`${label} must be representable in whole cents.`);
  }
  return minorUnits;
}

export function assertBalancedEntries(entries: readonly LedgerEntry[]): void {
  if (entries.length < 2) {
    throw new Error("A ledger journal requires at least two entries.");
  }

  let debits = 0;
  let credits = 0;
  for (const entry of entries) {
    if (
      !entry.accountId ||
      !Number.isSafeInteger(entry.amountMinor) ||
      entry.amountMinor <= 0 ||
      (entry.side !== "debit" && entry.side !== "credit")
    ) {
      throw new Error("Ledger entries require an account, a valid side, and a positive safe-integer amount.");
    }
    if (entry.side === "debit") debits += entry.amountMinor;
    else credits += entry.amountMinor;
  }

  if (!Number.isSafeInteger(debits) || !Number.isSafeInteger(credits) || debits !== credits) {
    throw new Error("Ledger journal debits and credits must balance.");
  }
}

export function createOpeningBalanceJournal({
  accountId,
  amountMinor,
  createdAt = new Date(),
  idempotencyKey = `opening:${accountId}`,
  actorEmail = "system:ledger-migration",
  reason,
}: {
  accountId: string;
  amountMinor: number;
  createdAt?: Date;
  idempotencyKey?: string;
  actorEmail?: string;
  reason: string;
}): LedgerJournal {
  const entries: LedgerEntry[] = [
    {
      accountId: "system:opening-balance-clearing:USD",
      accountKind: "opening_balance_clearing",
      side: "debit",
      amountMinor,
    },
    {
      accountId,
      accountKind: "customer_liability",
      side: "credit",
      amountMinor,
    },
  ];
  assertBalancedEntries(entries);

  const id = randomUUID();
  return {
    id,
    reference: `LED-${id.replace(/-/g, "").slice(0, 16).toUpperCase()}`,
    kind: "opening_balance",
    status: "posted",
    currency: "USD",
    idempotencyKey,
    accountId,
    amountMinor,
    actorEmail,
    reason,
    entries,
    createdAt,
  };
}

export function createBalanceAdjustmentJournal({
  accountId,
  balanceDeltaMinor,
  createdAt = new Date(),
  idempotencyKey,
  operation,
  requestedAmountMinor,
  actorEmail,
  reason,
}: {
  accountId: string;
  balanceDeltaMinor: number;
  createdAt?: Date;
  idempotencyKey: string;
  operation: BalanceAdjustmentOperation;
  requestedAmountMinor: number;
  actorEmail: string;
  reason: string;
}): LedgerJournal {
  if (!Number.isSafeInteger(balanceDeltaMinor) || balanceDeltaMinor === 0) {
    throw new Error("A balance adjustment must change the account balance by a safe, non-zero amount.");
  }
  if (!Number.isSafeInteger(requestedAmountMinor) || requestedAmountMinor < 0) {
    throw new Error("The requested balance adjustment amount is invalid.");
  }

  const amountMinor = Math.abs(balanceDeltaMinor);
  const increasesLiability = balanceDeltaMinor > 0;
  const entries: LedgerEntry[] = [
    {
      accountId: "system:admin-adjustment-clearing:USD",
      accountKind: "balance_adjustment_clearing",
      side: increasesLiability ? "debit" : "credit",
      amountMinor,
    },
    {
      accountId,
      accountKind: "customer_liability",
      side: increasesLiability ? "credit" : "debit",
      amountMinor,
    },
  ];
  assertBalancedEntries(entries);

  const id = randomUUID();
  return {
    id,
    reference: `LED-${id.replace(/-/g, "").slice(0, 16).toUpperCase()}`,
    kind: "balance_adjustment",
    status: "posted",
    currency: "USD",
    idempotencyKey,
    accountId,
    amountMinor,
    operation,
    requestedAmountMinor,
    actorEmail,
    reason,
    entries,
    createdAt,
  };
}

export function createTransferJournal({
  sourceAccountId,
  destinationAccountId,
  amountMinor,
  idempotencyKey,
  actorEmail,
  reason,
  createdAt = new Date(),
}: {
  sourceAccountId: string;
  destinationAccountId: string;
  amountMinor: number;
  idempotencyKey: string;
  actorEmail: string;
  reason?: string;
  createdAt?: Date;
}): LedgerJournal {
  if (!sourceAccountId || !destinationAccountId || sourceAccountId === destinationAccountId) {
    throw new Error("A transfer requires two different customer accounts.");
  }
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new Error("A transfer amount must be a positive safe integer.");
  }

  const entries: LedgerEntry[] = [
    {
      accountId: sourceAccountId,
      accountKind: "customer_liability",
      side: "debit",
      amountMinor,
    },
    {
      accountId: destinationAccountId,
      accountKind: "customer_liability",
      side: "credit",
      amountMinor,
    },
  ];
  assertBalancedEntries(entries);

  const id = randomUUID();
  return {
    id,
    reference: `TRF-${id.replace(/-/g, "").slice(0, 16).toUpperCase()}`,
    kind: "transfer",
    status: "posted",
    currency: "USD",
    idempotencyKey,
    accountId: sourceAccountId,
    sourceAccountId,
    destinationAccountId,
    amountMinor,
    actorEmail,
    reason: reason?.trim() || "Internal Finorra customer transfer",
    entries,
    createdAt,
  };
}

export function createCustomerDebitJournal({
  accountId,
  amountMinor,
  idempotencyKey,
  actorEmail,
  transactionType,
  description,
  requestFingerprint,
  createdAt = new Date(),
}: {
  accountId: string;
  amountMinor: number;
  idempotencyKey: string;
  actorEmail: string;
  transactionType: Exclude<CustomerTransactionType, "savings_contribution">;
  description: string;
  requestFingerprint: string;
  createdAt?: Date;
}): LedgerJournal {
  if (!accountId || !Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new Error("A customer debit requires an account and a positive safe-integer amount.");
  }
  if (!description.trim() || !requestFingerprint) {
    throw new Error("A customer debit requires a description and request fingerprint.");
  }

  const entries: LedgerEntry[] = [
    {
      accountId,
      accountKind: "customer_liability",
      side: "debit",
      amountMinor,
    },
    {
      accountId: "system:customer-transaction-clearing:USD",
      accountKind: "customer_transaction_clearing",
      side: "credit",
      amountMinor,
    },
  ];
  assertBalancedEntries(entries);

  const id = randomUUID();
  return {
    id,
    reference: `TXN-${id.replace(/-/g, "").slice(0, 16).toUpperCase()}`,
    kind: "customer_transaction",
    status: "posted",
    currency: "USD",
    idempotencyKey,
    accountId,
    amountMinor,
    actorEmail,
    reason: description.trim(),
    transactionType,
    description: description.trim(),
    requestFingerprint,
    entries,
    createdAt,
  };
}

export function createSavingsContributionJournal({
  accountId,
  goalId,
  amountMinor,
  idempotencyKey,
  actorEmail,
  description,
  requestFingerprint,
  createdAt = new Date(),
}: {
  accountId: string;
  goalId: string;
  amountMinor: number;
  idempotencyKey: string;
  actorEmail: string;
  description: string;
  requestFingerprint: string;
  createdAt?: Date;
}): LedgerJournal {
  if (!accountId || !goalId || !Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new Error("A savings contribution requires an account, goal, and positive safe-integer amount.");
  }
  if (!description.trim() || !requestFingerprint) {
    throw new Error("A savings contribution requires a description and request fingerprint.");
  }

  const destinationAccountId = `savings-goal:${goalId}`;
  const entries: LedgerEntry[] = [
    {
      accountId,
      accountKind: "customer_liability",
      side: "debit",
      amountMinor,
    },
    {
      accountId: destinationAccountId,
      accountKind: "customer_savings_goal",
      side: "credit",
      amountMinor,
    },
  ];
  assertBalancedEntries(entries);

  const id = randomUUID();
  return {
    id,
    reference: `SAV-${id.replace(/-/g, "").slice(0, 16).toUpperCase()}`,
    kind: "customer_transaction",
    status: "posted",
    currency: "USD",
    idempotencyKey,
    accountId,
    sourceAccountId: accountId,
    destinationAccountId,
    amountMinor,
    actorEmail,
    reason: description.trim(),
    transactionType: "savings_contribution",
    description: description.trim(),
    requestFingerprint,
    entries,
    createdAt,
  };
}

export function getLedgerBalanceMinor(
  journals: readonly Pick<LedgerJournal, "status" | "entries">[],
  accountId: string,
): number {
  let balance = 0;
  for (const journal of journals) {
    if (journal.status !== "posted") continue;
    for (const entry of journal.entries) {
      if (entry.accountId !== accountId) continue;
      balance += entry.side === "credit" ? entry.amountMinor : -entry.amountMinor;
    }
  }
  if (!Number.isSafeInteger(balance)) {
    throw new Error("Calculated ledger balance exceeds the safe integer range.");
  }
  return balance;
}
