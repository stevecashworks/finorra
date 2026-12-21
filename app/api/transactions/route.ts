import { createHash, randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserRole } from "@/lib/account";
import { getActiveCustomerEmail } from "@/lib/customer-access";
import {
  accountSnapshotFilter,
  CustomerLedgerError,
  getCustomerAccountBalance,
} from "@/lib/customer-ledger";
import { customerDataPlans } from "@/lib/customer-transaction-options";
import {
  assertBalancedEntries,
  createCustomerDebitJournal,
  createSavingsContributionJournal,
  toMinorUnits,
  type LedgerJournal,
} from "@/lib/ledger";
import { getDatabase } from "@/lib/mongodb";
import {
  createCustomerDebitNotification,
  type CustomerNotification,
} from "@/lib/notifications";
import { sendCustomerTransactionEmail } from "@/lib/email";
import {
  authorizeTransactionPin,
  maximumTransactionPinAttempts,
  TransactionPinError,
} from "@/lib/transaction-pin";

const paymentSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("bill_payment"),
    sourceAccountId: z.string().trim().min(1).max(100),
    service: z.enum(["Electricity", "Water", "Gas", "Internet"]),
    billReference: z.string().trim().min(1).max(64),
    amount: z.string().trim().regex(/^\d{1,13}(?:\.\d{1,2})?$/),
    transactionPin: z.string().regex(/^\d{4}$/),
  }),
  z.object({
    type: z.literal("data_purchase"),
    sourceAccountId: z.string().trim().min(1).max(100),
    phoneNumber: z.string().regex(/^\d{10,15}$/),
    plan: z.enum(["1gb", "5gb", "10gb"]),
    transactionPin: z.string().regex(/^\d{4}$/),
  }),
  z.object({
    type: z.literal("savings_contribution"),
    sourceAccountId: z.string().trim().min(1).max(100),
    goalId: z.string().uuid(),
    amount: z.string().trim().regex(/^\d{1,13}(?:\.\d{1,2})?$/),
    transactionPin: z.string().regex(/^\d{4}$/),
  }),
]);

const idempotencyKeySchema = z.string().uuid();

class CustomerTransactionError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "CustomerTransactionError";
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

function parseAmountMinor(value: string): number {
  const [whole, fraction = ""] = value.split(".");
  const amountMinor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new CustomerTransactionError("Enter a bill amount greater than zero.", 400);
  }
  return amountMinor;
}

function getTransactionDetails(input: z.infer<typeof paymentSchema>) {
  if (input.type === "bill_payment") {
    const amountMinor = parseAmountMinor(input.amount);
    const maskedReference = input.billReference.length > 4
      ? ` ending ${input.billReference.slice(-4)}`
      : "";
    return {
      amountMinor,
      description: `${input.service} bill payment${maskedReference}`,
      fingerprintData: {
        type: input.type,
        sourceAccountId: input.sourceAccountId,
        service: input.service,
        billReference: input.billReference,
        amountMinor,
      },
    };
  }

  if (input.type === "data_purchase") {
    const plan = customerDataPlans[input.plan];
    return {
      amountMinor: plan.amountMinor,
      description: `Mobile data purchase (${plan.label}) for number ending ${input.phoneNumber.slice(-4)}`,
      fingerprintData: {
        type: input.type,
        sourceAccountId: input.sourceAccountId,
        phoneNumber: input.phoneNumber,
        plan: input.plan,
      },
    };
  }

  const amountMinor = parseAmountMinor(input.amount);
  return {
    amountMinor,
    description: "Savings goal contribution",
    fingerprintData: {
      type: input.type,
      sourceAccountId: input.sourceAccountId,
      goalId: input.goalId,
      amountMinor,
    },
  };
}

function getHistoryItem(journal: LedgerJournal, accountId: string, accountLastFour: string) {
  if (journal.kind === "transfer") {
    const entry = journal.entries.find((candidate) => candidate.accountId === accountId);
    if (!entry) return null;
    return {
      id: journal.id,
      title: entry.side === "debit" ? "Transfer sent" : "Transfer received",
      detail: journal.reason,
      category: "Transfer",
      amountMinor: journal.amountMinor,
      direction: entry.side,
      reference: journal.reference,
      accountLastFour,
      createdAt: journal.createdAt.toISOString(),
    };
  }

  if (journal.kind !== "customer_transaction") return null;
  const title = journal.transactionType === "bill_payment"
    ? "Bill payment"
    : journal.transactionType === "savings_contribution"
      ? "Savings contribution"
      : "Mobile data purchase";
  const category = journal.transactionType === "bill_payment"
    ? "Utilities"
    : journal.transactionType === "savings_contribution"
      ? "Savings"
      : "Mobile";
  return {
    id: journal.id,
    title,
    detail: journal.description || journal.reason,
    category,
    amountMinor: journal.amountMinor,
    direction: "debit" as const,
    reference: journal.reference,
    accountLastFour,
    createdAt: journal.createdAt.toISOString(),
  };
}

export async function GET() {
  const customer = await getActiveCustomerEmail();
  if ("error" in customer) {
    return NextResponse.json({ error: customer.error }, { status: customer.status });
  }

  try {
    const db = await getDatabase();
    const accounts = await db.collection("accounts")
      .find({ ownerEmail: customer.email }, { projection: { id: 1, accountNumber: 1 } })
      .toArray();
    const accountDetails = new Map(
      accounts.map((account) => [
        String(account.id),
        typeof account.accountNumber === "string" ? account.accountNumber.slice(-4) : "",
      ]),
    );
    if (!accountDetails.size) return NextResponse.json({ transactions: [] });

    const journals = await db.collection<LedgerJournal>("ledger_journals")
      .find({
        status: "posted",
        "entries.accountId": { $in: [...accountDetails.keys()] },
      })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray();

    const transactions = journals.flatMap((journal) => {
      const journalAccountIds = journal.kind === "transfer"
        ? [journal.sourceAccountId, journal.destinationAccountId]
          .filter((accountId): accountId is string => Boolean(accountId && accountDetails.has(accountId)))
        : accountDetails.has(journal.accountId)
          ? [journal.accountId]
          : [];
      return journalAccountIds
        .map((accountId) => getHistoryItem(
          journal,
          accountId,
          accountDetails.get(accountId) || "",
        ))
        .filter((transaction): transaction is NonNullable<typeof transaction> => transaction !== null);
    });
    return NextResponse.json({ transactions });
  } catch (error) {
    console.error("Loading customer transaction history failed", error);
    return NextResponse.json({ error: "Could not load transaction history." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const customer = await getActiveCustomerEmail();
  if ("error" in customer) {
    return NextResponse.json({ error: customer.error }, { status: customer.status });
  }

  const parsed = paymentSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter valid payment details and your four-digit transaction PIN." },
      { status: 400 },
    );
  }
  const input = parsed.data;
  const parsedKey = idempotencyKeySchema.safeParse(request.headers.get("Idempotency-Key"));
  if (!parsedKey.success) {
    return NextResponse.json({ error: "A valid Idempotency-Key header is required." }, { status: 400 });
  }

  let details: ReturnType<typeof getTransactionDetails>;
  try {
    details = getTransactionDetails(input);
  } catch (error) {
    if (error instanceof CustomerTransactionError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
  const requestFingerprint = createHash("sha256")
    .update(JSON.stringify(details.fingerprintData))
    .digest("hex");

  try {
    const db = await getDatabase();
    const users = db.collection("users");
    const accounts = db.collection("accounts");
    const journals = db.collection<LedgerJournal>("ledger_journals");
    const notifications = db.collection<CustomerNotification>("notifications");
    const user = await users.findOne(
      { email: customer.email },
      {
        projection: {
          _id: 1,
          customerStatus: 1,
          role: 1,
          adminRole: 1,
          transactionPinHash: 1,
          transactionPinLockedUntil: 1,
        },
      },
    );
    if (!user) return NextResponse.json({ error: "User not found." }, { status: 404 });
    if (user.customerStatus === "suspended") {
      return NextResponse.json({ error: "This account is suspended." }, { status: 403 });
    }
    if (user.role === "admin" || user.adminRole || getUserRole(customer.email) !== "customer") {
      return NextResponse.json({ error: "Customer access is required to make a payment." }, { status: 403 });
    }

    await journals.createIndex(
      { idempotencyKey: 1 },
      {
        unique: true,
        partialFilterExpression: { idempotencyKey: { $type: "string" } },
      },
    );
    await notifications.createIndex({ userEmail: 1, createdAt: -1 });

    const idempotencyKey = `customer-transaction:${parsedKey.data}`;
    const existing = await journals.findOne({ idempotencyKey });
    if (existing) {
      if (
        existing.kind !== "customer_transaction" ||
        existing.actorEmail !== customer.email ||
        existing.requestFingerprint !== requestFingerprint
      ) {
        return NextResponse.json(
          { error: "This idempotency key was already used for a different transaction." },
          { status: 409 },
        );
      }
      return NextResponse.json({
        reference: existing.reference,
        duplicate: true,
      });
    }

    await authorizeTransactionPin({
      pin: input.transactionPin,
      pinHash: user.transactionPinHash,
      lockedUntil: user.transactionPinLockedUntil instanceof Date
        ? user.transactionPinLockedUntil
        : undefined,
      store: {
        clearExpiredLockout: async (now) => {
          await users.updateOne(
            { _id: user._id, transactionPinLockedUntil: { $lte: now } },
            {
              $set: { transactionPinFailedAttempts: 0 },
              $unset: { transactionPinLockedUntil: "" },
            },
          );
        },
        reserveAttempt: async (now) => {
          const reservation = await users.updateOne(
            {
              _id: user._id,
              $and: [
                {
                  $or: [
                    { transactionPinLockedUntil: { $exists: false } },
                    { transactionPinLockedUntil: { $lte: now } },
                  ],
                },
                {
                  $or: [
                    { transactionPinFailedAttempts: { $lt: maximumTransactionPinAttempts } },
                    { transactionPinFailedAttempts: { $exists: false } },
                  ],
                },
              ],
            },
            {
              $inc: { transactionPinFailedAttempts: 1 },
              $set: { transactionPinLastAttemptAt: now },
            },
          );
          return Boolean(reservation.modifiedCount);
        },
        getState: async () => {
          const state = await users.findOne(
            { _id: user._id },
            { projection: { transactionPinFailedAttempts: 1, transactionPinLockedUntil: 1 } },
          );
          return {
            failedAttempts: Number(state?.transactionPinFailedAttempts) || 0,
            lockedUntil: state?.transactionPinLockedUntil instanceof Date
              ? state.transactionPinLockedUntil
              : undefined,
          };
        },
        setLockout: async (until) => {
          await users.updateOne(
            {
              _id: user._id,
              transactionPinFailedAttempts: { $gte: maximumTransactionPinAttempts },
              $or: [
                { transactionPinLockedUntil: { $exists: false } },
                { transactionPinLockedUntil: { $lte: new Date() } },
              ],
            },
            { $set: { transactionPinLockedUntil: until } },
          );
        },
        resetAttempts: async () => {
          await users.updateOne(
            { _id: user._id },
            {
              $set: { transactionPinFailedAttempts: 0 },
              $unset: { transactionPinLockedUntil: "", transactionPinLastAttemptAt: "" },
            },
          );
        },
      },
    });

    const session = await mongoose.startSession();
    let result:
      | {
          journal: LedgerJournal;
          notification: CustomerNotification;
          balanceMinor: number;
        }
      | undefined;
    try {
      await session.withTransaction(async () => {
        const source = await accounts.findOne(
          { id: input.sourceAccountId, ownerEmail: customer.email },
          { session },
        );
        if (!source) throw new CustomerTransactionError("Choose one of your own source accounts.", 404);
        if ((source.status && source.status !== "active") || (source.currency && source.currency !== "USD")) {
          throw new CustomerTransactionError("The source account is not available for USD payments.", 409);
        }

        const currentUser = await users.findOne(
          { _id: user._id },
          {
            projection: {
              customerStatus: 1,
              role: 1,
              adminRole: 1,
              transactionPinHash: 1,
              savingsGoals: 1,
            },
            session,
          },
        );
        if (
          !currentUser ||
          currentUser.customerStatus === "suspended" ||
          currentUser.role === "admin" ||
          currentUser.adminRole ||
          currentUser.transactionPinHash !== user.transactionPinHash
        ) {
          throw new CustomerTransactionError("Your customer account or transaction PIN changed. Please try again.", 409);
        }

        let contributionGoal:
          | { id: string; savedAmount: number; targetAmount: number; nextSavedAmountMinor: number }
          | undefined;
        let description = details.description;
        if (input.type === "savings_contribution") {
          const goals = Array.isArray(currentUser.savingsGoals) ? currentUser.savingsGoals : [];
          const goal = goals.find((candidate): candidate is Record<string, unknown> =>
            typeof candidate === "object" &&
            candidate !== null &&
            "id" in candidate &&
            candidate.id === input.goalId,
          );
          if (!goal || typeof goal.name !== "string") {
            throw new CustomerTransactionError("That savings goal could not be found.", 404);
          }

          let savedAmountMinor: number;
          let targetAmountMinor: number;
          try {
            savedAmountMinor = toMinorUnits(goal.savedAmount ?? 0, "Savings goal balance");
            targetAmountMinor = toMinorUnits(goal.targetAmount, "Savings goal target");
          } catch {
            throw new CustomerTransactionError("The savings goal balance requires reconciliation.", 409);
          }
          const nextSavedAmountMinor = savedAmountMinor + details.amountMinor;
          if (!Number.isSafeInteger(nextSavedAmountMinor) || nextSavedAmountMinor > targetAmountMinor) {
            throw new CustomerTransactionError("This contribution would exceed the savings goal target.", 409);
          }

          contributionGoal = {
            id: input.goalId,
            savedAmount: Number(goal.savedAmount) || 0,
            targetAmount: Number(goal.targetAmount),
            nextSavedAmountMinor,
          };
          description = `Savings contribution to ${goal.name}`;
        }

        const accountId = String(source.id);
        const journalRecords = await journals.find(
          { status: "posted", "entries.accountId": accountId },
          { session },
        ).toArray();
        try {
          for (const journal of journalRecords) assertBalancedEntries(journal.entries);
        } catch {
          throw new CustomerTransactionError("The account ledger is invalid and requires reconciliation.", 409);
        }

        let currentBalance: ReturnType<typeof getCustomerAccountBalance>;
        try {
          currentBalance = getCustomerAccountBalance(source, journalRecords, customer.email);
        } catch (error) {
          if (error instanceof CustomerLedgerError) {
            throw new CustomerTransactionError(error.message, 409);
          }
          throw error;
        }
        if (currentBalance.openingJournal) {
          await journals.insertOne(currentBalance.openingJournal, { session });
        }

        const balanceMinor = currentBalance.balanceMinor - details.amountMinor;
        if (!Number.isSafeInteger(balanceMinor) || balanceMinor < 0) {
          throw new CustomerTransactionError("The source account does not have enough available funds.", 409);
        }
        const now = new Date();
        const journal = input.type === "savings_contribution"
          ? createSavingsContributionJournal({
              accountId,
              goalId: input.goalId,
              amountMinor: details.amountMinor,
              idempotencyKey,
              actorEmail: customer.email,
              description,
              requestFingerprint,
              createdAt: now,
            })
          : createCustomerDebitJournal({
              accountId,
              amountMinor: details.amountMinor,
              idempotencyKey,
              actorEmail: customer.email,
              transactionType: input.type,
              description,
              requestFingerprint,
              createdAt: now,
            });
        const accountUpdate = await accounts.updateOne(
          accountSnapshotFilter(source),
          {
            $set: {
              balance: balanceMinor / 100,
              balanceMinor,
              ledgerBalanceMinor: balanceMinor,
              ledgerEnabled: true,
              ledgerEnabledAt: source.ledgerEnabledAt || now,
              updatedAt: now,
            },
          },
          { session },
        );
        if (!accountUpdate.modifiedCount) {
          throw new CustomerTransactionError("The account balance changed. Refresh and try again.", 409);
        }

        if (source.isMain === true) {
          const userUpdate = await users.updateOne(
            { email: customer.email },
            { $set: { balance: balanceMinor / 100, balanceMinor, updatedAt: now } },
            { session },
          );
          if (!userUpdate.matchedCount) {
            throw new CustomerTransactionError("The account owner changed. Refresh and try again.", 409);
          }
        }

        if (contributionGoal) {
          const goalUpdate = await users.updateOne(
            {
              email: customer.email,
              savingsGoals: {
                $elemMatch: {
                  id: contributionGoal.id,
                  savedAmount: contributionGoal.savedAmount,
                  targetAmount: contributionGoal.targetAmount,
                },
              },
            },
            {
              $set: {
                "savingsGoals.$.savedAmount": contributionGoal.nextSavedAmountMinor / 100,
                updatedAt: now,
              },
            },
            { session },
          );
          if (!goalUpdate.modifiedCount) {
            throw new CustomerTransactionError("The savings goal changed. Refresh and try again.", 409);
          }
        }

        const notification = createCustomerDebitNotification({
          journal,
          userEmail: customer.email,
          accountLastFour: typeof source.accountNumber === "string"
            ? source.accountNumber.slice(-4)
            : "",
        });
        await journals.insertOne(journal, { session });
        await notifications.insertOne(notification, { session });
        result = { journal, notification, balanceMinor };
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const duplicate = await journals.findOne({ idempotencyKey });
        if (
          duplicate?.kind === "customer_transaction" &&
          duplicate.actorEmail === customer.email &&
          duplicate.requestFingerprint === requestFingerprint
        ) {
          return NextResponse.json({ reference: duplicate.reference, duplicate: true });
        }
        return NextResponse.json(
          { error: "This idempotency key was already used for a different transaction." },
          { status: 409 },
        );
      }
      throw error;
    } finally {
      await session.endSession();
    }

    if (!result) throw new Error("The customer transaction did not produce a result.");
    let emailNotificationSent = true;
    try {
      await sendCustomerTransactionEmail(result.notification);
    } catch (error) {
      emailNotificationSent = false;
      console.error("Sending customer transaction email failed", error);
    }
    return NextResponse.json(
      {
        reference: result.journal.reference,
        balanceMinor: result.balanceMinor,
        duplicate: false,
        emailNotificationSent,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof TransactionPinError || error instanceof CustomerTransactionError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const errorId = randomUUID();
    console.error(`Posting customer transaction failed (${errorId})`, error);
    const message = process.env.NODE_ENV === "development" && error instanceof Error
      ? `Transaction failed: ${error.message}`
      : `Could not complete the Finorra transaction. Reference: ${errorId}.`;
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
