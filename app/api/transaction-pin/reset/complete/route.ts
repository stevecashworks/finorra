import bcrypt from "bcryptjs";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDatabase } from "@/lib/mongodb";
import { isPredictableTransactionPin } from "@/lib/transaction-pin";

const resetSchema = z.object({
  token: z.string().regex(/^[a-f\d]{64}$/i),
  pin: z.string().regex(/^\d{4}$/),
  confirmation: z.string().regex(/^\d{4}$/),
});

export async function POST(request: Request) {
  const parsed = resetSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter the four-digit PIN and its confirmation from a valid reset link." },
      { status: 400 },
    );
  }
  if (parsed.data.pin !== parsed.data.confirmation) {
    return NextResponse.json({ error: "The PIN entries do not match." }, { status: 400 });
  }
  if (isPredictableTransactionPin(parsed.data.pin)) {
    return NextResponse.json({ error: "Choose a less predictable four-digit PIN." }, { status: 400 });
  }

  try {
    const tokenHash = createHash("sha256").update(parsed.data.token).digest("hex");
    const users = (await getDatabase()).collection("users");
    const now = new Date();
    const user = await users.findOne(
      {
        transactionPinResetTokenHash: tokenHash,
        transactionPinResetExpiresAt: { $gt: now },
        transactionPinHash: { $type: "string" },
        customerStatus: { $ne: "suspended" },
        role: { $ne: "admin" },
        adminRole: { $exists: false },
      },
      { projection: { _id: 1 } },
    );
    if (!user) {
      return NextResponse.json({ error: "This PIN reset link is invalid or expired. Request a new one." }, { status: 400 });
    }

    const pinHash = await bcrypt.hash(parsed.data.pin, 12);
    const updated = await users.updateOne(
      {
        _id: user._id,
        transactionPinResetTokenHash: tokenHash,
        transactionPinResetExpiresAt: { $gt: new Date() },
        customerStatus: { $ne: "suspended" },
        role: { $ne: "admin" },
        adminRole: { $exists: false },
      },
      {
        $set: {
          transactionPinHash: pinHash,
          transactionPinSetAt: new Date(),
          transactionPinFailedAttempts: 0,
          updatedAt: new Date(),
        },
        $unset: {
          transactionPinLockedUntil: "",
          transactionPinLastAttemptAt: "",
          transactionPinResetTokenHash: "",
          transactionPinResetExpiresAt: "",
          transactionPinResetRequestedAt: "",
        },
      },
    );
    if (!updated.modifiedCount) {
      return NextResponse.json({ error: "This PIN reset link is invalid or expired. Request a new one." }, { status: 400 });
    }

    return NextResponse.json({ message: "Your transaction PIN has been reset." });
  } catch (error) {
    console.error("Completing transaction PIN reset failed", error);
    return NextResponse.json({ error: "Could not reset your transaction PIN." }, { status: 500 });
  }
}
