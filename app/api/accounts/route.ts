import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { generateAccountNumber, getUserRole } from "@/lib/account";
import { getDatabase } from "@/lib/mongodb";

const accountSchema = z.object({
  name: z.string().trim().min(1).max(60),
  type: z.enum(["checking", "savings"]),
});

async function getCustomerEmail() {
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!email) return { error: "Unauthorized", status: 401 as const };
  if (getUserRole(email) !== "customer") return { error: "Forbidden", status: 403 as const };
  if (session?.user.customerStatus === "suspended") {
    return { error: "This account is suspended.", status: 403 as const };
  }
  return { email };
}

export async function GET() {
  const customer = await getCustomerEmail();
  if ("error" in customer) {
    return NextResponse.json({ error: customer.error }, { status: customer.status });
  }

  try {
    const db = await getDatabase();
    const users = db.collection("users");
    const user = await users.findOne(
      { email: customer.email },
      { projection: { accountNumber: 1, balance: 1 } },
    );
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

    const accounts = db.collection("accounts");
    const accountNumber = user.accountNumber || generateAccountNumber();
    const existingLegacyAccount = await accounts.findOne({
      ownerEmail: customer.email,
      accountNumber,
    });
    if (!existingLegacyAccount) {
      const currentAccounts = await accounts.countDocuments({ ownerEmail: customer.email });
      const legacyBalance =
        typeof user.balance === "number" && Number.isFinite(user.balance) && user.balance >= 0
          ? user.balance
          : 0;
      await accounts.insertOne({
        id: randomUUID(),
        ownerEmail: customer.email,
        name: "Everyday checking",
        type: "checking",
        accountNumber,
        balance: legacyBalance,
        isMain: currentAccounts === 0,
        createdAt: new Date().toISOString(),
      });
      if (!user.accountNumber) {
        await users.updateOne({ _id: user._id }, { $set: { accountNumber } });
      }
    }

    const items = await accounts
      .find({ ownerEmail: customer.email })
      .sort({ isMain: -1, createdAt: 1 })
      .toArray();
    return NextResponse.json({ accounts: items });
  } catch (error) {
    console.error("Loading accounts failed", error);
    return NextResponse.json({ error: "Could not load your accounts." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const customer = await getCustomerEmail();
  if ("error" in customer) {
    return NextResponse.json({ error: customer.error }, { status: customer.status });
  }

  let input: z.infer<typeof accountSchema>;
  try {
    input = accountSchema.parse(await request.json());
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError) {
      return NextResponse.json({ error: "Enter an account name and type." }, { status: 400 });
    }
    throw error;
  }

  try {
    const accounts = (await getDatabase()).collection("accounts");
    const isMain = !(await accounts.findOne({ ownerEmail: customer.email, isMain: true }));
    const account = {
      id: randomUUID(),
      ownerEmail: customer.email,
      ...input,
      accountNumber: generateAccountNumber(),
      balance: 0,
      isMain,
      createdAt: new Date().toISOString(),
    };
    await accounts.insertOne(account);
    return NextResponse.json({ account }, { status: 201 });
  } catch (error) {
    console.error("Creating account failed", error);
    return NextResponse.json({ error: "Could not create your account." }, { status: 500 });
  }
}