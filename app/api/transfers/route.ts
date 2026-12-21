import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserRole } from "@/lib/account";
import { getActiveCustomerEmail } from "@/lib/customer-access";
import {
  assertBalancedEntries,
  createOpeningBalanceJournal,
  createTransferJournal,
  getLedgerBalanceMinor,
  toMinorUnits,
  type LedgerJournal,
} from "@/lib/ledger";
import { getDatabase } from "@/lib/mongodb";
import { createTransferNotifications, type CustomerNotification } from "@/lib/notifications";
import { sendCustomerTransactionEmail } from "@/lib/email";
import {
  authorizeTransactionPin,
  maximumTransactionPinAttempts,
  TransactionPinError,
} from "@/lib/transaction-pin";

const transferSchema = z.object({
  sourceAccountId: z.string().trim().min(1).max(100),
  recipientAccountNumber: z.string().regex(/^\d{10}$/),
  amount: z.string().trim().regex(/^\d{1,13}(?:\.\d{1,2})?$/),
  reason: z.string().trim().max(140).optional(),
  transactionPin: z.string().regex(/^\d{4}$/),
});

const idempotencyKeySchema = z.string().uuid();

class TransferError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "TransferError";
  }
}

function parseAmountMinor(value: string): number {
  const [whole, fraction = ""] = value.split(".");
  const amountMinor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new TransferError("Enter a transfer amount greater than zero.", 400);
  }
  return amountMinor;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

function matchesTransfer(
  journal: LedgerJournal,
  input: z.infer<typeof transferSchema>,
  recipientAccountId: string,
  amountMinor: number,
  actorEmail: string,
  reason: string,
): boolean {
  return (
    journal.kind === "transfer" &&
    journal.actorEmail === actorEmail &&
    journal.sourceAccountId === input.sourceAccountId &&
    journal.destinationAccountId === recipientAccountId &&
    journal.amountMinor === amountMinor &&
    journal.reason === reason
  );
}

function getAccountLastFour(account: Record<string, unknown>): string {
  return typeof account.accountNumber === "string"
    ? account.accountNumber.slice(-4)
    : "";
}

function assertTransferAccountIsOpen(account: Record<string, unknown>, label: string) {
  if ((account.status && account.status !== "active") || (account.currency && account.currency !== "USD")) {
    throw new TransferError(`${label} is not available for USD transfers.`, 409);
  }
  if (typeof account.ownerEmail !== "string" || !account.ownerEmail) {
    throw new TransferError(`${label} has no valid owner record.`, 409);
  }
}

function accountSnapshotFilter(account: Record<string, unknown>) {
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

export async function POST(request: Request) {
  const customer = await getActiveCustomerEmail();
  if ("error" in customer) {
    return NextResponse.json({ error: customer.error }, { status: customer.status });
  }

  const parsed = transferSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Choose a source account, enter a valid Finorra account number, amount, and four-digit PIN." },
      { status: 400 },
    );
  }
  const input = parsed.data;
  const reason = input.reason || "Internal Finorra customer transfer";
  const parsedKey = idempotencyKeySchema.safeParse(request.headers.get("Idempotency-Key"));
  if (!parsedKey.success) {
    return NextResponse.json({ error: "A valid Idempotency-Key header is required." }, { status: 400 });
  }

  let amountMinor: number;
  try {
    amountMinor = parseAmountMinor(input.amount);
  } catch (error) {
    if (error instanceof TransferError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }

  try {
    const db = await getDatabase();
    const users = db.collection("users");
    const accounts = db.collection("accounts");
    const journals = db.collection<LedgerJournal>("ledger_journals");
    const notifications = db.collection<CustomerNotification>("notifications");
    const sender = await users.findOne(
      { email: customer.email },
      {
        projection: {
          _id: 1,
          customerStatus: 1,
          role: 1,
          adminRole: 1,
          transactionPinHash: 1,
          transactionPinFailedAttempts: 1,
          transactionPinLockedUntil: 1,
        },
      },
    );
    if (!sender) return NextResponse.json({ error: "User not found." }, { status: 404 });
    if (sender.customerStatus === "suspended") {
      return NextResponse.json({ error: "This account is suspended." }, { status: 403 });
    }
    if (
      sender.role === "admin" ||
      sender.adminRole ||
      getUserRole(customer.email) !== "customer"
    ) {
      return NextResponse.json({ error: "Customer access is required to transfer funds." }, { status: 403 });
    }

    const authorizeWithPin = () => authorizeTransactionPin({
      pin: input.transactionPin,
      pinHash: sender.transactionPinHash,
      lockedUntil: sender.transactionPinLockedUntil instanceof Date
        ? sender.transactionPinLockedUntil
        : undefined,
      store: {
        clearExpiredLockout: async (now) => {
          await users.updateOne(
            { _id: sender._id, transactionPinLockedUntil: { $lte: now } },
            {
              $set: { transactionPinFailedAttempts: 0 },
              $unset: { transactionPinLockedUntil: "" },
            },
          );
        },
        reserveAttempt: async (now) => {
          const reservation = await users.updateOne(
            {
              _id: sender._id,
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
            { _id: sender._id },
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
              _id: sender._id,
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
            { _id: sender._id },
            {
              $set: { transactionPinFailedAttempts: 0 },
              $unset: { transactionPinLockedUntil: "", transactionPinLastAttemptAt: "" },
            },
          );
        },
      },
    });

    await accounts.createIndex(
      { accountNumber: 1 },
      {
        unique: true,
        partialFilterExpression: { accountNumber: { $type: "string" } },
      },
    );
    await journals.createIndex(
      { idempotencyKey: 1 },
      {
        unique: true,
        partialFilterExpression: { idempotencyKey: { $type: "string" } },
      },
    );
    await notifications.createIndex({ userEmail: 1, createdAt: -1 });
    const recipient = await accounts.findOne({
      accountNumber: input.recipientAccountNumber,
    });
    if (!recipient) {
      return NextResponse.json({ error: "No Finorra account was found with that number." }, { status: 404 });
    }

    const idempotencyKey = `customer-transfer:${parsedKey.data}`;
    const existing = await journals.findOne({ idempotencyKey });
    if (existing) {
      if (!matchesTransfer(existing, input, String(recipient.id), amountMinor, customer.email, reason)) {
        return NextResponse.json(
          { error: "This idempotency key was already used for a different transfer." },
          { status: 409 },
        );
      }
      return NextResponse.json({
        reference: existing.reference,
        sourceBalanceMinor: null,
        duplicate: true,
      });
    }

    await authorizeWithPin();

    const session = await mongoose.startSession();
    let result:
      | {
          journal: LedgerJournal;
          sourceBalanceMinor: number;
          notifications: CustomerNotification[];
        }
      | undefined;
    try {
      await session.withTransaction(async () => {
        const source = await accounts.findOne(
          { id: input.sourceAccountId, ownerEmail: customer.email },
          { session },
        );
        if (!source) throw new TransferError("Choose one of your own source accounts.", 404);
        const destination = await accounts.findOne(
          { accountNumber: input.recipientAccountNumber },
          { session },
        );
        if (!destination) {
          throw new TransferError("No Finorra account was found with that number.", 404);
        }
        if (String(source.id) === String(destination.id)) {
          throw new TransferError("Choose a different account to receive this transfer.", 400);
        }
        assertTransferAccountIsOpen(source, "The source account");
        assertTransferAccountIsOpen(destination, "The recipient account");

        const senderEmail = String(source.ownerEmail).toLowerCase();
        const recipientEmail = String(destination.ownerEmail).toLowerCase();
        const owners = await users
          .find(
            { email: { $in: [...new Set([senderEmail, recipientEmail])] } },
            {
              projection: {
                email: 1,
                firstName: 1,
                lastName: 1,
                customerStatus: 1,
                role: 1,
                adminRole: 1,
                transactionPinHash: 1,
              },
              session,
            },
          )
          .toArray();
        const senderOwner = owners.find((owner) => owner.email === senderEmail);
        const recipientOwner = owners.find((owner) => owner.email === recipientEmail);
        if (!senderOwner || senderEmail !== customer.email) {
          throw new TransferError("The source account owner could not be verified.", 409);
        }
        if (
          senderOwner.customerStatus === "suspended" ||
          senderOwner.role === "admin" ||
          senderOwner.adminRole
        ) {
          throw new TransferError(
            senderOwner.customerStatus === "suspended"
              ? "This account is suspended."
              : "Customer access is required to transfer funds.",
            403,
          );
        }
        if (senderOwner.transactionPinHash !== sender.transactionPinHash) {
          throw new TransferError("Your transaction PIN changed. Please try again.", 409);
        }
        if (
          !recipientOwner ||
          recipientOwner.customerStatus === "suspended" ||
          recipientOwner.role === "admin" ||
          recipientOwner.adminRole ||
          getUserRole(recipientEmail) !== "customer"
        ) {
          throw new TransferError("The recipient account is not available for transfers.", 409);
        }

        const journalRecords = await journals
          .find(
            {
              status: "posted",
              "entries.accountId": { $in: [String(source.id), String(destination.id)] },
            },
            { session },
          )
          .toArray();
        try {
          for (const journal of journalRecords) assertBalancedEntries(journal.entries);
        } catch {
          throw new TransferError("An account ledger is invalid and requires reconciliation.", 409);
        }

        const currentBalance = async (account: Record<string, unknown>) => {
          let snapshotBalanceMinor: number;
          try {
            snapshotBalanceMinor = toMinorUnits(account.balance, "Stored account balance");
          } catch {
            throw new TransferError("An account balance is invalid and requires reconciliation.", 409);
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
              throw new TransferError("An account snapshot and ledger do not reconcile.", 409);
            }
            return journalBalanceMinor;
          }
          if (accountJournals.length && snapshotBalanceMinor !== journalBalanceMinor) {
            throw new TransferError("An account snapshot and ledger do not reconcile.", 409);
          }
          if (!accountJournals.length && snapshotBalanceMinor > 0) {
            const openingJournal = createOpeningBalanceJournal({
              accountId,
              amountMinor: snapshotBalanceMinor,
              idempotencyKey: `opening:account:${accountId}`,
              actorEmail: customer.email,
              reason: "Opening balance established from the stored account snapshot before the first customer transfer.",
            });
            await journals.insertOne(openingJournal, { session });
          }
          return accountJournals.length ? journalBalanceMinor : snapshotBalanceMinor;
        };

        const sourceBalanceMinor = await currentBalance(source);
        const destinationBalanceMinor = await currentBalance(destination);
        const newSourceBalanceMinor = sourceBalanceMinor - amountMinor;
        const newDestinationBalanceMinor = destinationBalanceMinor + amountMinor;
        if (!Number.isSafeInteger(newSourceBalanceMinor) || newSourceBalanceMinor < 0) {
          throw new TransferError("The source account does not have enough available funds.", 409);
        }
        if (!Number.isSafeInteger(newDestinationBalanceMinor)) {
          throw new TransferError("The recipient balance exceeds the supported range.", 409);
        }

        const now = new Date();
        const journal = createTransferJournal({
          sourceAccountId: String(source.id),
          destinationAccountId: String(destination.id),
          amountMinor,
          idempotencyKey,
          actorEmail: customer.email,
          reason,
          createdAt: now,
        });
        const senderName =
          [senderOwner.firstName, senderOwner.lastName]
            .filter((name): name is string => typeof name === "string" && name.trim().length > 0)
            .join(" ") || senderEmail;
        const recipientName =
          [recipientOwner.firstName, recipientOwner.lastName]
            .filter((name): name is string => typeof name === "string" && name.trim().length > 0)
            .join(" ") || recipientEmail;
        const sourceUpdate = await accounts.updateOne(
          accountSnapshotFilter(source),
          {
            $set: {
              balance: newSourceBalanceMinor / 100,
              balanceMinor: newSourceBalanceMinor,
              ledgerBalanceMinor: newSourceBalanceMinor,
              ledgerEnabled: true,
              ledgerEnabledAt: source.ledgerEnabledAt || now,
              updatedAt: now,
            },
          },
          { session },
        );
        const destinationUpdate = await accounts.updateOne(
          accountSnapshotFilter(destination),
          {
            $set: {
              balance: newDestinationBalanceMinor / 100,
              balanceMinor: newDestinationBalanceMinor,
              ledgerBalanceMinor: newDestinationBalanceMinor,
              ledgerEnabled: true,
              ledgerEnabledAt: destination.ledgerEnabledAt || now,
              updatedAt: now,
            },
          },
          { session },
        );
        if (!sourceUpdate.modifiedCount || !destinationUpdate.modifiedCount) {
          throw new TransferError("An account balance changed. Refresh and try again.", 409);
        }

        const ownerBalances = new Map<string, number>();
        if (source.isMain === true) {
          ownerBalances.set(senderEmail, newSourceBalanceMinor);
        }
        if (destination.isMain === true) {
          if (ownerBalances.has(recipientEmail)) {
            throw new TransferError("The account owner has conflicting main-account records.", 409);
          }
          ownerBalances.set(recipientEmail, newDestinationBalanceMinor);
        }
        for (const [ownerEmail, balanceMinor] of ownerBalances) {
          const ownerUpdate = await users.updateOne(
            { email: ownerEmail },
            {
              $set: {
                balance: balanceMinor / 100,
                balanceMinor,
                updatedAt: now,
              },
            },
            { session },
          );
          if (!ownerUpdate.matchedCount) {
            throw new TransferError("An account owner changed. Refresh and try again.", 409);
          }
        }

        await journals.insertOne(journal, { session });
        const transferNotifications = createTransferNotifications({
          journal,
          senderEmail,
          senderName,
          senderAccountLastFour: getAccountLastFour(source),
          recipientEmail,
          recipientName,
          recipientAccountLastFour: getAccountLastFour(destination),
        });
        await notifications.insertMany(transferNotifications, { session });
        result = {
          journal,
          sourceBalanceMinor: newSourceBalanceMinor,
          notifications: transferNotifications,
        };
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const duplicate = await journals.findOne({ idempotencyKey });
        if (duplicate && matchesTransfer(duplicate, input, String(recipient.id), amountMinor, customer.email, reason)) {
          return NextResponse.json({
            reference: duplicate.reference,
            sourceBalanceMinor: null,
            duplicate: true,
          });
        }
        return NextResponse.json(
          { error: "This idempotency key was already used for a different transfer." },
          { status: 409 },
        );
      }
      throw error;
    } finally {
      await session.endSession();
    }

    if (!result) throw new Error("The transfer transaction did not produce a result.");
    const emailResults = await Promise.allSettled(
      result.notifications.map((notification) => sendCustomerTransactionEmail(notification)),
    );
    const emailNotificationsSent = emailResults.every((emailResult) => emailResult.status === "fulfilled");
    if (!emailNotificationsSent) {
      for (const emailResult of emailResults) {
        if (emailResult.status === "rejected") {
          console.error("Sending transfer notification email failed", emailResult.reason);
        }
      }
    }
    return NextResponse.json(
      {
        reference: result.journal.reference,
        sourceBalanceMinor: result.sourceBalanceMinor,
        duplicate: false,
        emailNotificationsSent,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof TransferError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof TransactionPinError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const errorId = randomUUID();
    console.error(`Posting customer transfer failed (${errorId})`, error);
    const message = process.env.NODE_ENV === "development" && error instanceof Error
      ? `Transfer failed: ${error.message}`
      : `Could not complete the Finorra transfer. Reference: ${errorId}.`;
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
