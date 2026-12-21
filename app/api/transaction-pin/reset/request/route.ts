import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getActiveCustomerEmail } from "@/lib/customer-access";
import { getDatabase } from "@/lib/mongodb";
import { GmailOAuthTokenError, sendTransactionPinResetEmail } from "@/lib/email";

const resetLifetimeMs = 15 * 60 * 1000;
const resetCooldownMs = 60 * 1000;

export async function POST() {
  const customer = await getActiveCustomerEmail();
  if ("error" in customer) {
    return NextResponse.json({ error: customer.error }, { status: customer.status });
  }

  try {
    const users = (await getDatabase()).collection("users");
    const user = await users.findOne(
      {
        email: customer.email,
        customerStatus: { $ne: "suspended" },
        role: { $ne: "admin" },
        adminRole: { $exists: false },
        transactionPinHash: { $type: "string" },
      },
      { projection: { _id: 1, firstName: 1 } },
    );
    if (!user) {
      return NextResponse.json({ error: "No transaction PIN is set for this account." }, { status: 404 });
    }

    const now = new Date();
    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const expiresAt = new Date(now.getTime() + resetLifetimeMs);
    const started = await users.updateOne(
      {
        _id: user._id,
        transactionPinHash: { $type: "string" },
        $or: [
          { transactionPinResetRequestedAt: { $exists: false } },
          { transactionPinResetRequestedAt: { $lte: new Date(now.getTime() - resetCooldownMs) } },
        ],
      },
      {
        $set: {
          transactionPinResetTokenHash: tokenHash,
          transactionPinResetExpiresAt: expiresAt,
          transactionPinResetRequestedAt: now,
        },
      },
    );
    if (!started.modifiedCount) {
      return NextResponse.json(
        { error: "Please wait one minute before requesting another PIN reset link." },
        { status: 429 },
      );
    }

    try {
      if (!process.env.AUTH_URL) {
        throw new Error("AUTH_URL must be configured to send transaction PIN reset emails.");
      }
      const resetUrl = new URL("/reset-transaction-pin", process.env.AUTH_URL);
      resetUrl.searchParams.set("token", token);
      await sendTransactionPinResetEmail({
        email: customer.email,
        firstName: String(user.firstName ?? ""),
        resetUrl: resetUrl.toString(),
      });
    } catch (error) {
      await users.updateOne(
        { _id: user._id, transactionPinResetTokenHash: tokenHash },
        {
          $unset: {
            transactionPinResetTokenHash: "",
            transactionPinResetExpiresAt: "",
            transactionPinResetRequestedAt: "",
          },
        },
      );
      console.error("Sending transaction PIN reset email failed", error);
      if (error instanceof GmailOAuthTokenError) {
        const message = error.code === "invalid_grant"
          ? "Email delivery needs to be reconnected. Please ask an administrator to reconnect Gmail."
          : error.code === "invalid_client"
            ? "Email delivery is misconfigured. Please ask an administrator to check the Google OAuth credentials."
            : "Email delivery is temporarily unavailable. Please try again later.";
        return NextResponse.json({ error: message }, { status: 503 });
      }
      return NextResponse.json(
        { error: "Could not send the PIN reset email. Please try again later." },
        { status: 500 },
      );
    }

    return NextResponse.json({
      message: `A PIN reset link was sent to ${customer.email}. It expires in 15 minutes. Check your spam or junk folder if it doesn't arrive.`,
    });
  } catch (error) {
    console.error("Requesting transaction PIN reset failed", error);
    return NextResponse.json({ error: "Could not request a PIN reset link." }, { status: 500 });
  }
}
