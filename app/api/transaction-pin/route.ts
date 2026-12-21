import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveCustomerEmail } from "@/lib/customer-access";
import { getDatabase } from "@/lib/mongodb";
import { isPredictableTransactionPin } from "@/lib/transaction-pin";

const pinSchema = z.object({
  pin: z.string().regex(/^\d{4}$/),
  confirmation: z.string().regex(/^\d{4}$/),
});

export async function POST(request: Request) {
  const customer = await getActiveCustomerEmail();
  if ("error" in customer) {
    return NextResponse.json({ error: customer.error }, { status: customer.status });
  }

  const parsed = pinSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a four-digit transaction PIN and confirmation." }, { status: 400 });
  }
  if (parsed.data.pin !== parsed.data.confirmation) {
    return NextResponse.json({ error: "The PIN entries do not match." }, { status: 400 });
  }
  if (isPredictableTransactionPin(parsed.data.pin)) {
    return NextResponse.json({ error: "Choose a less predictable four-digit PIN." }, { status: 400 });
  }

  try {
    const users = (await getDatabase()).collection("users");
    const user = await users.findOne(
      { email: customer.email },
      {
        projection: {
          _id: 1,
          customerStatus: 1,
          role: 1,
          adminRole: 1,
          transactionPinHash: 1,
        },
      },
    );
    if (!user) return NextResponse.json({ error: "User not found." }, { status: 404 });
    if (user.customerStatus === "suspended") {
      return NextResponse.json({ error: "This account is suspended." }, { status: 403 });
    }
    if (user.role === "admin" || user.adminRole) {
      return NextResponse.json({ error: "Customer access is required to set a transaction PIN." }, { status: 403 });
    }
    if (typeof user.transactionPinHash === "string") {
      return NextResponse.json({ error: "A transaction PIN is already set." }, { status: 409 });
    }

    const pinHash = await bcrypt.hash(parsed.data.pin, 12);
    const update = await users.updateOne(
      {
        _id: user._id,
        customerStatus: { $ne: "suspended" },
        role: { $ne: "admin" },
        adminRole: { $exists: false },
        $or: [
          { transactionPinHash: { $exists: false } },
          { transactionPinHash: null },
        ],
      },
      {
        $set: {
          transactionPinHash: pinHash,
          transactionPinSetAt: new Date(),
          transactionPinFailedAttempts: 0,
        },
        $unset: { transactionPinLockedUntil: "", transactionPinLastAttemptAt: "" },
      },
    );
    if (!update.modifiedCount) {
      return NextResponse.json({ error: "A transaction PIN is already set." }, { status: 409 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Setting customer transaction PIN failed", error);
    return NextResponse.json({ error: "Could not set your transaction PIN." }, { status: 500 });
  }
}
