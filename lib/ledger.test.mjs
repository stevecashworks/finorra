import assert from "node:assert/strict";
import test from "node:test";
import {
  assertBalancedEntries,
  createBalanceAdjustmentJournal,
  createCustomerDebitJournal,
  createSavingsContributionJournal,
  createTransferJournal,
  getLedgerBalanceMinor,
} from "./ledger.ts";

function createAdjustment(overrides) {
  return createBalanceAdjustmentJournal({
    accountId: "account-1",
    balanceDeltaMinor: 1250,
    idempotencyKey: "admin-adjustment:test",
    operation: "credit",
    requestedAmountMinor: 1250,
    actorEmail: "finance@example.test",
    reason: "Correcting a verified account balance.",
    ...overrides,
  });
}

test("credits increase the account ledger balance with balanced entries", () => {
  const journal = createAdjustment({});

  assertBalancedEntries(journal.entries);
  assert.equal(getLedgerBalanceMinor([journal], "account-1"), 1250);
  assert.equal(journal.entries.find((entry) => entry.accountId === "account-1")?.side, "credit");
});

test("debits decrease the account ledger balance", () => {
  const journal = createAdjustment({
    balanceDeltaMinor: -250,
    operation: "debit",
    requestedAmountMinor: 250,
  });

  assertBalancedEntries(journal.entries);
  assert.equal(getLedgerBalanceMinor([journal], "account-1"), -250);
  assert.equal(journal.entries.find((entry) => entry.accountId === "account-1")?.side, "debit");
});

test("setting a lower target balance is recorded as a debit", () => {
  const journal = createAdjustment({
    balanceDeltaMinor: -500,
    operation: "set_balance",
    requestedAmountMinor: 1000,
  });

  assertBalancedEntries(journal.entries);
  assert.equal(journal.amountMinor, 500);
  assert.equal(journal.entries.find((entry) => entry.accountId === "account-1")?.side, "debit");
});

test("zero-value balance changes are rejected", () => {
  assert.throws(
    () => createAdjustment({ balanceDeltaMinor: 0 }),
    /must change the account balance/,
  );
});

test("internal transfer journals debit the sender and credit the recipient", () => {
  const journal = createTransferJournal({
    sourceAccountId: "account-source",
    destinationAccountId: "account-destination",
    amountMinor: 7250,
    idempotencyKey: "customer-transfer:test",
    actorEmail: "sender@example.test",
  });

  assertBalancedEntries(journal.entries);
  assert.equal(journal.kind, "transfer");
  assert.equal(getLedgerBalanceMinor([journal], "account-source"), -7250);
  assert.equal(getLedgerBalanceMinor([journal], "account-destination"), 7250);
});

test("transfers reject the same account and non-positive amounts", () => {
  assert.throws(
    () => createTransferJournal({
      sourceAccountId: "same-account",
      destinationAccountId: "same-account",
      amountMinor: 100,
      idempotencyKey: "customer-transfer:self",
      actorEmail: "sender@example.test",
    }),
    /two different customer accounts/,
  );
  assert.throws(
    () => createTransferJournal({
      sourceAccountId: "account-source",
      destinationAccountId: "account-destination",
      amountMinor: 0,
      idempotencyKey: "customer-transfer:zero",
      actorEmail: "sender@example.test",
    }),
    /positive safe integer/,
  );
});

test("customer debit journals debit the customer and credit internal clearing", () => {
  const journal = createCustomerDebitJournal({
    accountId: "customer-account",
    amountMinor: 1250,
    idempotencyKey: "customer-transaction:test",
    actorEmail: "customer@example.test",
    transactionType: "bill_payment",
    description: "Electricity bill payment",
    requestFingerprint: "fingerprint",
  });

  assertBalancedEntries(journal.entries);
  assert.equal(journal.kind, "customer_transaction");
  assert.equal(journal.entries[0].side, "debit");
  assert.equal(journal.entries[0].accountId, "customer-account");
  assert.equal(journal.entries[1].side, "credit");
  assert.equal(journal.entries[1].accountKind, "customer_transaction_clearing");
  assert.equal(journal.amountMinor, 1250);
  assert.equal(journal.reason, "Electricity bill payment");
});

test("savings contribution journals debit the account and credit the savings goal", () => {
  const journal = createSavingsContributionJournal({
    accountId: "customer-account",
    goalId: "goal-1",
    amountMinor: 1250,
    idempotencyKey: "savings-contribution:test",
    actorEmail: "customer@example.test",
    description: "Savings contribution to Emergency fund",
    requestFingerprint: "fingerprint",
  });

  assertBalancedEntries(journal.entries);
  assert.equal(journal.transactionType, "savings_contribution");
  assert.equal(journal.entries[0].accountId, "customer-account");
  assert.equal(journal.entries[0].side, "debit");
  assert.equal(journal.entries[1].accountId, "savings-goal:goal-1");
  assert.equal(journal.entries[1].side, "credit");
  assert.equal(journal.amountMinor, 1250);
});
