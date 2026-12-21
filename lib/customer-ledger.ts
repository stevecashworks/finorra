import {
  createOpeningBalanceJournal,
  getLedgerBalanceMinor,
  toMinorUnits,
  type LedgerJournal,
} from "@/lib/ledger";

export class CustomerLedgerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CustomerLedgerError";
  }
}

export function accountSnapshotFilter(account: Record<string, unknown>) {
  const filter: Record<string, unknown> = {
    _id: account._id,
    ownerEmail: account.ownerEmail,
  };
  for (const field of ["balance", "balanceMinor", "status", "isMain", "ledgerBalanceMinor"]) {
    filter[field] = Object.prototype.hasOwnProperty.call(account, field)
      ? account[field]
      : { $exists: false };
  }
  filter.ledgerEnabled = account.ledgerEnabled === true ? true : { $ne: true };
  return filter;
}

export function getCustomerAccountBalance(
  account: Record<string, unknown>,
  journalRecords: readonly LedgerJournal[],
  actorEmail: string,
  openingBalanceReason = "Opening balance established from the stored account snapshot before the first customer transaction.",
): { balanceMinor: number; openingJournal?: LedgerJournal } {
  let snapshotBalanceMinor: number;
  try {
    snapshotBalanceMinor = toMinorUnits(account.balance, "Stored account balance");
  } catch {
    throw new CustomerLedgerError("An account balance is invalid and requires reconciliation.");
  }

  const accountId = String(account.id);
  const accountJournals = journalRecords.filter((journal) =>
    journal.entries.some((entry) => entry.accountId === accountId),
  );
  const journalBalanceMinor = getLedgerBalanceMinor(accountJournals, accountId);
  if (account.ledgerEnabled === true) {
    if (
      !Number.isSafeInteger(account.ledgerBalanceMinor) ||
      account.ledgerBalanceMinor !== journalBalanceMinor ||
      snapshotBalanceMinor !== journalBalanceMinor ||
      (account.balanceMinor !== undefined &&
        account.balanceMinor !== journalBalanceMinor)
    ) {
      throw new CustomerLedgerError("An account snapshot and ledger do not reconcile.");
    }
    return { balanceMinor: journalBalanceMinor };
  }

  if (accountJournals.length && snapshotBalanceMinor !== journalBalanceMinor) {
    throw new CustomerLedgerError("An account snapshot and ledger do not reconcile.");
  }
  if (!accountJournals.length && snapshotBalanceMinor > 0) {
    return {
      balanceMinor: snapshotBalanceMinor,
      openingJournal: createOpeningBalanceJournal({
        accountId,
        amountMinor: snapshotBalanceMinor,
        idempotencyKey: `opening:account:${accountId}`,
        actorEmail,
        reason: openingBalanceReason,
      }),
    };
  }
  return { balanceMinor: accountJournals.length ? journalBalanceMinor : snapshotBalanceMinor };
}
