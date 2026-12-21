import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDatabase } from "@/lib/mongodb";
import { sendPasswordResetEmail } from "@/lib/email";

const requestSchema = z.object({
  email: z.string().trim().email(),
});

const resetLifetimeMs = 15 * 60 * 1000;
const resetCooldownMs = 60 * 1000;

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }

  const email = parsed.data.email.toLowerCase();
  const db = await getDatabase();
  const users = db.collection("users");
  const user = await users.findOne(
    { email, passwordHash: { $exists: true } },
    { projection: { _id: 1, firstName: 1 } },
  );
  const now = new Date();

  if (user) {
    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const expiresAt = new Date(now.getTime() + resetLifetimeMs);

    const resetStarted = await users.updateOne(
      {
        _id: user._id,
        $or: [
          { passwordResetRequestedAt: { $exists: false } },
          { passwordResetRequestedAt: { $lte: new Date(now.getTime() - resetCooldownMs) } },
        ],
      },
      {
        $set: {
          passwordResetTokenHash: tokenHash,
          passwordResetExpiresAt: expiresAt,
          passwordResetRequestedAt: now,
        },
      },
    );

    if (resetStarted.modifiedCount === 1) {
      if (!process.env.AUTH_URL) {
        throw new Error("AUTH_URL must be configured to send password reset emails.");
      }

      const resetUrl = new URL("/reset-password", process.env.AUTH_URL);
      resetUrl.searchParams.set("token", token);
      await sendPasswordResetEmail({
        email,
        firstName: String(user.firstName ?? ""),
        resetUrl: resetUrl.toString(),
      });
    }
  }

  return NextResponse.json({
    message: "If an account with that email supports password sign-in, reset instructions will be sent. Check your spam or junk folder if they don't arrive.",
  });
}
