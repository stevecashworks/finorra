import { randomInt, randomUUID } from "node:crypto";
import nextEnv from "@next/env";
import mongoose from "mongoose";

const { loadEnvConfig } = nextEnv;
const confirmationPhrase = "FINORA_LEDGER_V1";
const apply = process.argv.includes("--apply");
const confirmApply = process.argv.includes(`--confirm=${confirmationPhrase}`);
const systemAccountId = "system:opening-balance-clearing:USD";

function toMinorUnits(value, label) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(`${label} must be a finite, non-negative number.`);
  }
  const minorUnits = Math.round(value * 100);
  if (!Number.isSafeInteger(minorUnits) || Math.abs(value * 100 - minorUnits) > 1e-7) {
    throw new Error(`${label} must be representable in whole cents.`);
  }
  return minorUnits;
}

function getAdminEmails() {
  return (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

async function findUniqueAccountNumber(accounts, session) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const number = `${randomInt(100_000, 1_000_000)}${randomInt(1_000, 10_000)}`;
    if (!(await accounts.findOne({ accountNumber: number }, { session }))) return number;
  }
  throw new Error("Could not generate an unused account number.");
}

function makeOpeningJournal(accountId, amountMinor, idempotencyKey, reason) {
  const id = randomUUID();
  const entries = [
    {
      accountId: systemAccountId,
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
  const debits = entries
    .filter((entry) => entry.side === "debit")
    .reduce((total, entry) => total + entry.amountMinor, 0);
  const credits = entries
    .filter((entry) => entry.side === "credit")
    .reduce((total, entry) => total + entry.amountMinor, 0);
  if (debits !== credits) throw new Error("Opening journal failed its balance check.");

  return {
    id,
    reference: `LED-${id.replace(/-/g, "").slice(0, 16).toUpperCase()}`,
    kind: "opening_balance",
    status: "posted",
    currency: "USD",
    idempotencyKey,
    accountId,
    amountMinor,
    actorEmail: "system:ledger-migration",
    reason,
    entries,
    createdAt: new Date(),
  };
}

async function migrateExistingAccount(db, account, expectedAmountMinor) {
  const accounts = db.collection("accounts");
  const journals = db.collection("ledger_journals");
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const current = await accounts.findOne({ _id: account._id }, { session });
      if (!current || current.ledgerEnabled) return;
      const amountMinor = toMinorUnits(current.balance, `Account ${current.id} balance`);
      if (amountMinor !== expectedAmountMinor) {
        throw new Error(`Account ${current.id} balance changed after preflight.`);
      }
      if (current.currency && current.currency !== "USD") {
        throw new Error(`Account ${current.id} is not denominated in USD.`);
      }

      if (amountMinor > 0) {
        const idempotencyKey = `opening:account:${current.id}`;
        const existing = await journals.findOne({ idempotencyKey }, { session });
        if (existing) throw new Error(`Opening journal already exists for account ${current.id}.`);
        await journals.insertOne(
          makeOpeningJournal(
            current.id,
            amountMinor,
            idempotencyKey,
            "Opening balance copied from the account's stored balance during the controlled ledger migration.",
          ),
          { session },
        );
      }

      await accounts.updateOne(
        { _id: current._id, ledgerEnabled: { $ne: true } },
        {
          $set: {
            ledgerEnabled: true,
            ledgerBalanceMinor: amountMinor,
            balanceMinor: amountMinor,
            ledgerEnabledAt: new Date(),
          },
        },
        { session },
      );
    });
  } finally {
    await session.endSession();
  }
}

async function migrateLegacyUserBalance(db, user, expectedAmountMinor) {
  const accounts = db.collection("accounts");
  const users = db.collection("users");
  const journals = db.collection("ledger_journals");
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const currentUser = await users.findOne({ _id: user._id }, { session });
      if (!currentUser || currentUser.ledgerAccountId) return;
      const existingAccount = await accounts.findOne(
        { ownerEmail: currentUser.email },
        { session },
      );
      if (existingAccount) return;

      const amountMinor = toMinorUnits(currentUser.balance, `Customer ${currentUser._id} balance`);
      if (amountMinor !== expectedAmountMinor) {
        throw new Error(`Customer ${currentUser._id} balance changed after preflight.`);
      }
      if (amountMinor <= 0) return;
      const accountId = `legacy-${String(currentUser._id)}`;
      const existingJournal = await journals.findOne(
        { idempotencyKey: `opening:user:${String(currentUser._id)}` },
        { session },
      );
      if (existingJournal) {
        throw new Error(`Opening journal already exists for customer ${currentUser._id}.`);
      }
      const accountNumber =
        (typeof currentUser.accountNumber === "string" && currentUser.accountNumber) ||
        await findUniqueAccountNumber(accounts, session);
      const account = {
        id: accountId,
        ownerEmail: currentUser.email,
        name: "Everyday checking",
        type: "checking",
        accountNumber,
        balance: amountMinor / 100,
        balanceMinor: amountMinor,
        currency: "USD",
        isMain: true,
        status: "active",
        ledgerEnabled: true,
        ledgerBalanceMinor: amountMinor,
        ledgerEnabledAt: new Date(),
        createdAt: new Date().toISOString(),
      };

      await accounts.insertOne(account, { session });
      await journals.insertOne(
        makeOpeningJournal(
          accountId,
          amountMinor,
          `opening:user:${String(currentUser._id)}`,
          "Opening balance copied from the customer's legacy stored balance during the controlled ledger migration.",
        ),
        { session },
      );
      await users.updateOne(
        { _id: currentUser._id, ledgerAccountId: { $exists: false } },
        { $set: { accountNumber, ledgerAccountId: accountId, updatedAt: new Date() } },
        { session },
      );
    });
  } finally {
    await session.endSession();
  }
}

async function main() {
  const requestedNodeEnv = process.env.NODE_ENV;
  loadEnvConfig(process.cwd());
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is not configured.");
  if (apply && requestedNodeEnv !== "development") {
    throw new Error("Ledger migration writes are allowed only when NODE_ENV=development.");
  }
  if (apply && !confirmApply) {
    throw new Error(`Pass --confirm=${confirmationPhrase} to apply the migration.`);
  }

  await mongoose.connect(process.env.MONGODB_URI, {
    dbName: process.env.MONGODB_DB || "finorra",
  });

  try {
    const db = mongoose.connection.db;
    if (!db) throw new Error("MongoDB connected without an active database.");
    const accounts = db.collection("accounts");
    const users = db.collection("users");
    const adminEmails = getAdminEmails();
    const issues = [];
    const accountPlans = [];
    const legacyPlans = [];
    let accountCount = 0;
    let legacyCount = 0;
    let totalMinor = 0;

    for await (const account of accounts.find({ ownerEmail: { $nin: adminEmails } })) {
      if (account.ledgerEnabled) continue;
      accountCount += 1;
      try {
        if (typeof account.id !== "string" || !account.id) {
          throw new Error("Account has no stable id.");
        }
        if (typeof account.ownerEmail !== "string" || !account.ownerEmail) {
          throw new Error(`Account ${account.id} has no owner email.`);
        }
        const amountMinor = toMinorUnits(account.balance, `Account ${account.id} balance`);
        if (account.currency && account.currency !== "USD") {
          throw new Error(`Unsupported currency ${account.currency}.`);
        }
        if (amountMinor > 0) {
          const existing = await db.collection("ledger_journals").findOne({
            idempotencyKey: `opening:account:${account.id}`,
          });
          if (existing) throw new Error(`Opening journal already exists for account ${account.id}.`);
        }
        accountPlans.push({ account, amountMinor });
        totalMinor += amountMinor;
        if (!Number.isSafeInteger(totalMinor)) {
          throw new Error("Opening balance total exceeds the safe integer range.");
        }
      } catch (error) {
        issues.push(String(error));
      }
    }

    for await (const user of users.find({
      email: { $nin: adminEmails },
      balance: { $type: "number" },
      ledgerAccountId: { $exists: false },
    })) {
      if (user.balance === 0) continue;
      const hasAccount = await accounts.findOne({ ownerEmail: user.email }, { projection: { _id: 1 } });
      if (hasAccount) continue;
      try {
        if (typeof user.email !== "string" || !user.email) {
          throw new Error(`Customer ${user._id} has no email address.`);
        }
        const amountMinor = toMinorUnits(user.balance, `Customer ${user._id} balance`);
        const accountId = `legacy-${String(user._id)}`;
        if (await accounts.findOne({ id: accountId }, { projection: { _id: 1 } })) {
          throw new Error(`Legacy account id already exists for customer ${user._id}.`);
        }
        const existing = await db.collection("ledger_journals").findOne({
          idempotencyKey: `opening:user:${String(user._id)}`,
        });
        if (existing) throw new Error(`Opening journal already exists for customer ${user._id}.`);
        legacyCount += 1;
        legacyPlans.push({ user, amountMinor });
        totalMinor += amountMinor;
        if (!Number.isSafeInteger(totalMinor)) {
          throw new Error("Opening balance total exceeds the safe integer range.");
        }
      } catch (error) {
        issues.push(String(error));
      }
    }

    if (issues.length) {
      console.error("Reconciliation issues:");
      for (const issue of issues) console.error(`- ${issue}`);
      process.exitCode = 1;
      return;
    }

    if (apply) {
      await db.collection("ledger_journals").createIndex(
        { idempotencyKey: 1 },
        {
          unique: true,
          partialFilterExpression: { idempotencyKey: { $type: "string" } },
        },
      );
      for (const { account, amountMinor } of accountPlans) {
        await migrateExistingAccount(db, account, amountMinor);
      }
      for (const { user, amountMinor } of legacyPlans) {
        await migrateLegacyUserBalance(db, user, amountMinor);
      }
    }

    console.log(`${apply ? "Applied" : "Dry run"}: ${accountCount} account record(s), ${legacyCount} legacy balance(s).`);
    console.log(`Stored opening value: ${(totalMinor / 100).toFixed(2)} USD.`);
    if (!apply) {
      console.log("No data was changed. Review the reconciliation output before applying.");
      console.log("A write run requires NODE_ENV=development, --apply, and the explicit confirmation phrase.");
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error("Ledger migration failed:", error);
  process.exitCode = 1;
});
