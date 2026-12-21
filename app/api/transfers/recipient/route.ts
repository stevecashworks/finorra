import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserRole } from "@/lib/account";
import { getActiveCustomerEmail } from "@/lib/customer-access";
import { getDatabase } from "@/lib/mongodb";

const recipientSchema = z.object({
  accountNumber: z.string().regex(/^\d{10}$/),
});

const lookupLimit = 30;
const lookupWindowMs = 10 * 60 * 1000;

export async function POST(request: Request) {
  const customer = await getActiveCustomerEmail();
  if ("error" in customer) {
    return NextResponse.json({ error: customer.error }, { status: customer.status });
  }

  const parsed = recipientSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a valid 10-digit Finorra account number." }, { status: 400 });
  }

  try {
    const db = await getDatabase();
    const users = db.collection("users");
    const sender = await users.findOne(
      { email: customer.email },
      {
        projection: {
          _id: 1,
          customerStatus: 1,
          role: 1,
          adminRole: 1,
        },
      },
    );
    if (!sender) return NextResponse.json({ error: "User not found." }, { status: 404 });
    if (sender.customerStatus === "suspended") {
      return NextResponse.json({ error: "This account is suspended." }, { status: 403 });
    }
    if (sender.role === "admin" || sender.adminRole) {
      return NextResponse.json({ error: "Customer access is required to look up a recipient." }, { status: 403 });
    }
    const reserveRecipientLookup = async () => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const now = new Date();
        const cutoff = new Date(now.getTime() - lookupWindowMs);
        const state = await users.findOne(
          { _id: sender._id },
          {
            projection: {
              transferRecipientLookupWindowStartedAt: 1,
              transferRecipientLookupCount: 1,
            },
          },
        );
        if (!state) return false;

        const windowStartedAt = state.transferRecipientLookupWindowStartedAt;
        if (windowStartedAt instanceof Date && windowStartedAt > cutoff) {
          const update = await users.updateOne(
            {
              _id: sender._id,
              transferRecipientLookupWindowStartedAt: windowStartedAt,
              transferRecipientLookupCount: { $lt: lookupLimit },
            },
            { $inc: { transferRecipientLookupCount: 1 } },
          );
          if (update.modifiedCount) return true;
          if (Number(state.transferRecipientLookupCount) >= lookupLimit) return false;
          continue;
        }

        const update = await users.updateOne(
          {
            _id: sender._id,
            $or: [
              { transferRecipientLookupWindowStartedAt: { $exists: false } },
              { transferRecipientLookupWindowStartedAt: { $lte: cutoff } },
            ],
          },
          {
            $set: {
              transferRecipientLookupWindowStartedAt: now,
              transferRecipientLookupCount: 1,
            },
          },
        );
        if (update.modifiedCount) return true;
      }
      return false;
    };
    if (!(await reserveRecipientLookup())) {
      return NextResponse.json(
        { error: "Too many recipient lookups. Please wait a few minutes before trying again." },
        { status: 429 },
      );
    }

    const accounts = db.collection("accounts");
    await accounts.createIndex(
      { accountNumber: 1 },
      {
        unique: true,
        partialFilterExpression: { accountNumber: { $type: "string" } },
      },
    );
    const account = await accounts.findOne({ accountNumber: parsed.data.accountNumber });
    if (!account || typeof account.ownerEmail !== "string") {
      return NextResponse.json({ error: "No Finorra account was found with that number." }, { status: 404 });
    }
    if (
      (account.status && account.status !== "active") ||
      (account.currency && account.currency !== "USD")
    ) {
      return NextResponse.json({ error: "This account is not available to receive transfers." }, { status: 409 });
    }

    const ownerEmail = account.ownerEmail.toLowerCase();
    const owner = await users.findOne(
      { email: ownerEmail },
      {
        projection: {
          firstName: 1,
          lastName: 1,
          customerStatus: 1,
          role: 1,
          adminRole: 1,
        },
      },
    );
    if (
      !owner ||
      owner.customerStatus === "suspended" ||
      getUserRole(ownerEmail) !== "customer" ||
      owner.role === "admin" ||
      owner.adminRole
    ) {
      return NextResponse.json({ error: "This account is not available to receive transfers." }, { status: 409 });
    }

    const recipientName = [owner.firstName, owner.lastName]
      .filter((name): name is string => typeof name === "string")
      .map((name) => name.trim())
      .filter(Boolean)
      .join(" ");
    if (!recipientName) {
      return NextResponse.json(
        { error: "The account holder's name could not be verified. Transfers to this account are unavailable." },
        { status: 409 },
      );
    }

    return NextResponse.json(
      {
        recipient: {
          name: recipientName,
          accountLastFour: parsed.data.accountNumber.slice(-4),
          accountType: typeof account.type === "string" ? account.type : "account",
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Looking up transfer recipient failed", error);
    return NextResponse.json({ error: "Could not verify this recipient." }, { status: 500 });
  }
}
