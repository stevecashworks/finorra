import bcrypt from "bcryptjs";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDatabase } from "@/lib/mongodb";

const completeSchema = z.object({
  token: z.string().regex(/^[a-f\d]{64}$/i),
  password: z
    .string()
    .min(8)
    .regex(/[a-z]/)
    .regex(/[A-Z]/)
    .regex(/[0-9]/)
    .regex(/[^A-Za-z0-9]/),
});

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "This reset link is invalid or expired." }, { status: 400 });
  }

  const parsed = completeSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Use a password with at least 8 characters, uppercase and lowercase letters, a number, and a symbol." },
      { status: 400 },
    );
  }

  const tokenHash = createHash("sha256").update(parsed.data.token).digest("hex");
  const users = (await getDatabase()).collection("users");
  const tokenMatch = await users.findOne(
    {
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: { $gt: new Date() },
      passwordHash: { $exists: true },
    },
    { projection: { _id: 1 } },
  );
  if (!tokenMatch) {
    return NextResponse.json({ error: "This reset link is invalid or expired." }, { status: 400 });
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  const result = await users.updateOne(
    {
      _id: tokenMatch._id,
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: { $gt: new Date() },
      passwordHash: { $exists: true },
    },
    {
      $set: { passwordHash, updatedAt: new Date() },
      $unset: {
        passwordResetTokenHash: "",
        passwordResetExpiresAt: "",
        passwordResetRequestedAt: "",
      },
    },
  );

  if (result.modifiedCount !== 1) {
    return NextResponse.json({ error: "This reset link is invalid or expired." }, { status: 400 });
  }

  return NextResponse.json({ message: "Your password has been reset." });
}
