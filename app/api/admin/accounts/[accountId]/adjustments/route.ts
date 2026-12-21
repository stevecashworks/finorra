import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminContextForPermission } from "@/lib/admin-auth";
import { sendCustomerTransactionEmail } from "@/lib/email";
import {
  assertBalancedEntries,
  createBalanceAdjustmentJournal,
  createOpeningBalanceJournal,
  getLedgerBalanceMinor,
  toMinorUnits,
  type LedgerJournal,
} from "@/lib/ledger";
import { getDatabase } from "@/lib/mongodb";
import { createCustomerBalanceNotification, type CustomerNotification } from "@/lib/notifications";

const adjustmentSchema = z.object({
  operation: z.enum(["credit", "debit", "set_balance"]),
  amount: z.string().trim().regex(/^\d{1,13}(?:\.\d{1,2})?$/),
  reason: z.string().trim().min(8).max(500),
});

const idempotencyKeySchema = z.string().uuid();

class AdjustmentError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "AdjustmentError";
  }
}

function parseAmountMinor(value: string): number {
  const [whole, fraction = ""] = value.split(".");
  const amountMinor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(amountMinor)) {
    throw new AdjustmentError("Amount exceeds the supported balance range.", 400);
  }
  return amountMinor;
}

function matchesExistingAdjustment(
  journal: Pick<
    LedgerJournal,
    "accountId" | "kind" | "operation" | "requestedAmountMinor" | "reason"
  >,
  accountId: string,
  input: z.infer<typeof adjustmentSchema>,
  requestedAmountMinor: number,
) {
  return (
    journal.accountId === accountId &&
    journal.kind === "balance_adjustment" &&
    journal.operation === input.operation &&
    journal.requestedAmountMinor === requestedAmountMinor &&
    journal.reason === input.reason
  );
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ accountId: string }> },
) {
  const admin = await getAdminContextForPermission("accounts.balance.adjust");
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsedInput = adjustmentSchema.safeParse(await request.json().catch(() => null));
  if (!parsedInput.success) {
    return NextResponse.json(
      { error: "Choose an operation, enter a valid USD amount, and provide a reason of at least 8 characters." },
      { status: 400 },
    );
  }
  const input = parsedInput.data;
  const parsedKey = idempotencyKeySchema.safeParse(
    request.headers.get("Idempotency-Key"),
  );
  if (!parsedKey.success) {
    return NextResponse.json(
      { error: "A valid Idempotency-Key header is required." },
      { status: 400 },
    );
  }

  let requestedAmountMinor: number;
  try {
    requestedAmountMinor = parseAmountMinor(input.amount);
  } catch (error) {
    if (error instanceof AdjustmentError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
  if (input.operation !== "set_balance" && requestedAmountMinor === 0) {
    return NextResponse.json({ error: "Credit and debit amounts must be greater than zero." }, { status: 400 });
  }

  const { accountId } = await params;
  const idempotencyKey = `admin-adjustment:${parsedKey.data}`;

  try {
    const db = await getDatabase();
    const accounts = db.collection("accounts");
    const journals = db.collection<LedgerJournal>("ledger_journals");
    const notifications = db.collection<CustomerNotification>("notifications");
    await notifications.createIndex({ userEmail: 1, createdAt: -1 });
    await journals.createIndex(
      { idempotencyKey: 1 },
      {
        unique: true,
        partialFilterExpression: { idempotencyKey: { $type: "string" } },
      },
    );

    const existing = await journals.findOne({ idempotencyKey });
    if (existing) {
      if (!matchesExistingAdjustment(existing, accountId, input, requestedAmountMinor)) {
        return NextResponse.json(
          { error: "This idempotency key was already used for a different adjustment." },
          { status: 409 },
        );
      }
      const current = await accounts.findOne({ id: accountId });
      if (!current) return NextResponse.json({ error: "Account record not found." }, { status: 404 });
      if (!Number.isSafeInteger(current.ledgerBalanceMinor)) {
        return NextResponse.json(
          { error: "Account balance projection is invalid and requires reconciliation." },
          { status: 409 },
        );
      }
      return NextResponse.json({
        journal: {
          id: String(existing.id || existing._id),
          reference: String(existing.reference || existing.id || existing._id),
        },
        balanceMinor: current.ledgerBalanceMinor,
        duplicate: true,
      });
    }

    const session = await mongoose.startSession();
    let result:
      | {
          journal: LedgerJournal;
          notification: CustomerNotification;
          previousBalanceMinor: number;
          balanceMinor: number;
        }
      | undefined;
    try {
      await session.withTransaction(async () => {
        const account = await accounts.findOne({ id: accountId }, { session });
        if (!account) throw new AdjustmentError("Account record not found.", 404);
        if (account.status === "closed") {
          throw new AdjustmentError("Closed accounts cannot be adjusted.", 409);
        }
        if (account.currency && account.currency !== "USD") {
          throw new AdjustmentError("Only USD account balances can be adjusted.", 409);
        }
        if (typeof account.ownerEmail !== "string" || !account.ownerEmail) {
          throw new AdjustmentError("This account has no owner record to update.", 409);
        }

        const users = db.collection("users");
        const owner = await users.findOne(
          { email: account.ownerEmail },
          { projection: { _id: 1 }, session },
        );
        if (!owner) throw new AdjustmentError("The account owner record was not found.", 409);

        let snapshotBalanceMinor: number;
        try {
          snapshotBalanceMinor = toMinorUnits(account.balance, "Stored account balance");
        } catch {
          throw new AdjustmentError(
            "Stored account balance is invalid and requires reconciliation.",
            409,
          );
        }

        const accountJournals = journals.find(
          { status: "posted", "entries.accountId": accountId },
          { projection: { status: 1, entries: 1 }, session },
        );
        const journalRecords = await accountJournals.toArray();
        let journalBalanceMinor: number;
        try {
          for (const journal of journalRecords) {
            assertBalancedEntries(journal.entries);
          }
          journalBalanceMinor = getLedgerBalanceMinor(journalRecords, accountId);
        } catch {
          throw new AdjustmentError(
            "The account ledger contains an invalid journal and must be reconciled before adjusting it.",
            409,
          );
        }
        const hasJournalHistory = journalRecords.length > 0;
        if (account.ledgerEnabled === true) {
          if (
            !Number.isSafeInteger(account.ledgerBalanceMinor) ||
            account.ledgerBalanceMinor !== journalBalanceMinor ||
            snapshotBalanceMinor !== journalBalanceMinor ||
            (account.balanceMinor !== undefined &&
              account.balanceMinor !== journalBalanceMinor)
          ) {
            throw new AdjustmentError(
              "The account snapshot and ledger do not reconcile. Reconcile this account before adjusting it.",
              409,
            );
          }
        } else if (hasJournalHistory && snapshotBalanceMinor !== journalBalanceMinor) {
          throw new AdjustmentError(
            "The account snapshot and ledger do not reconcile. Reconcile this account before adjusting it.",
            409,
          );
        } else if (!hasJournalHistory && snapshotBalanceMinor > 0) {
          await journals.insertOne(
            createOpeningBalanceJournal({
              accountId,
              amountMinor: snapshotBalanceMinor,
              idempotencyKey: `opening:account:${accountId}`,
              actorEmail: admin.email,
              reason: "Opening balance established from the stored account snapshot before the first admin adjustment.",
            }),
            { session },
          );
        }

        const previousBalanceMinor = account.ledgerEnabled === true || hasJournalHistory
          ? journalBalanceMinor
          : snapshotBalanceMinor;
        const balanceDeltaMinor =
          input.operation === "credit"
            ? requestedAmountMinor
            : input.operation === "debit"
              ? -requestedAmountMinor
              : requestedAmountMinor - previousBalanceMinor;
        if (balanceDeltaMinor === 0) {
          throw new AdjustmentError("The account already has that balance.", 409);
        }
        const balanceMinor = previousBalanceMinor + balanceDeltaMinor;
        if (
          !Number.isSafeInteger(balanceMinor) ||
          balanceMinor < 0 ||
          !Number.isSafeInteger(balanceDeltaMinor)
        ) {
          throw new AdjustmentError("The adjustment would produce an invalid account balance.", 409);
        }

        const journal = createBalanceAdjustmentJournal({
          accountId,
          balanceDeltaMinor,
          idempotencyKey,
          operation: input.operation,
          requestedAmountMinor,
          actorEmail: admin.email,
          reason: input.reason,
        });
        assertBalancedEntries(journal.entries);
        const notification = createCustomerBalanceNotification({
          journal,
          userEmail: account.ownerEmail,
          accountLastFour: typeof account.accountNumber === "string"
            ? account.accountNumber.slice(-4)
            : "",
          direction: balanceDeltaMinor > 0 ? "credit" : "debit",
        });

        const expectedAccount: Record<string, unknown> = { _id: account._id };
        expectedAccount.status = Object.prototype.hasOwnProperty.call(account, "status")
          ? account.status
          : { $exists: false };
        expectedAccount.isMain = Object.prototype.hasOwnProperty.call(account, "isMain")
          ? account.isMain
          : { $exists: false };
        expectedAccount.balance = Object.prototype.hasOwnProperty.call(account, "balance")
          ? account.balance
          : { $exists: false };
        expectedAccount.ledgerEnabled = account.ledgerEnabled === true
          ? true
          : { $ne: true };
        if (account.ledgerEnabled === true) {
          expectedAccount.ledgerBalanceMinor = account.ledgerBalanceMinor;
        } else if (Object.prototype.hasOwnProperty.call(account, "ledgerBalanceMinor")) {
          expectedAccount.ledgerBalanceMinor = account.ledgerBalanceMinor;
        } else {
          expectedAccount.ledgerBalanceMinor = { $exists: false };
        }

        const now = new Date();
        const accountUpdate = await accounts.updateOne(
          expectedAccount,
          {
            $set: {
              balance: balanceMinor / 100,
              balanceMinor,
              ledgerBalanceMinor: balanceMinor,
              ledgerEnabled: true,
              ledgerEnabledAt: account.ledgerEnabledAt || now,
              updatedAt: now,
            },
          },
          { session },
        );
        if (!accountUpdate.modifiedCount) {
          throw new AdjustmentError("Account balance changed; refresh and try again.", 409);
        }

        if (account.isMain) {
          const ownerUpdate = await users.updateOne(
            { _id: owner._id },
            { $set: { balance: balanceMinor / 100, balanceMinor, updatedAt: now } },
            { session },
          );
          if (!ownerUpdate.matchedCount) {
            throw new AdjustmentError("The account owner changed; refresh and try again.", 409);
          }
        }

        await journals.insertOne(journal, { session });
        await notifications.insertOne(notification, { session });
        await db.collection("admin_audit_logs").insertOne(
          {
            actorEmail: admin.email,
            action: "account.balance.adjusted",
            resourceType: "account",
            resourceId: accountId,
            operation: input.operation,
            amountMinor: journal.amountMinor,
            currency: "USD",
            reason: input.reason,
            previousValue: (previousBalanceMinor / 100).toFixed(2),
            newValue: (balanceMinor / 100).toFixed(2),
            ledgerReference: journal.reference,
            createdAt: now,
          },
          { session },
        );
        result = { journal, notification, previousBalanceMinor, balanceMinor };
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const duplicate = await journals.findOne({ idempotencyKey });
        if (duplicate) {
          if (!matchesExistingAdjustment(duplicate, accountId, input, requestedAmountMinor)) {
            return NextResponse.json(
              { error: "This idempotency key was already used for a different adjustment." },
              { status: 409 },
            );
          }
          const current = await accounts.findOne({ id: accountId });
          if (!current) return NextResponse.json({ error: "Account record not found." }, { status: 404 });
          if (!Number.isSafeInteger(current.ledgerBalanceMinor)) {
            return NextResponse.json(
              { error: "Account balance projection is invalid and requires reconciliation." },
              { status: 409 },
            );
          }
          return NextResponse.json({
            journal: {
              id: String(duplicate.id || duplicate._id),
              reference: String(duplicate.reference || duplicate.id || duplicate._id),
            },
            balanceMinor: current.ledgerBalanceMinor,
            duplicate: true,
          });
        }
      }
      throw error;
    } finally {
      await session.endSession();
    }

    if (!result) throw new Error("The balance adjustment transaction did not produce a result.");
    let emailNotificationSent = true;
    try {
      await sendCustomerTransactionEmail(result.notification);
    } catch (error) {
      emailNotificationSent = false;
      console.error("Sending balance adjustment notification email failed", error);
    }
    return NextResponse.json(
      {
        journal: { id: result.journal.id, reference: result.journal.reference },
        previousBalanceMinor: result.previousBalanceMinor,
        balanceMinor: result.balanceMinor,
        emailNotificationSent,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof AdjustmentError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Posting admin account adjustment failed", error);
    return NextResponse.json({ error: "Could not post the account adjustment." }, { status: 500 });
  }
}
