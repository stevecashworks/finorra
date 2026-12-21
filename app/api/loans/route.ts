import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { getUserRole } from "@/lib/account";
import { getDatabase } from "@/lib/mongodb";

const loanSchema = z.object({
  amount: z.number().finite().positive().max(100_000_000),
  termMonths: z.number().int().min(1).max(120),
  purpose: z.string().trim().min(3).max(300),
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
    const loans = await (await getDatabase())
      .collection("loans")
      .find({ ownerEmail: customer.email })
      .sort({ submittedAt: -1 })
      .toArray();
    return NextResponse.json({ loans });
  } catch (error) {
    console.error("Loading loan requests failed", error);
    return NextResponse.json({ error: "Could not load your loan requests." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const customer = await getCustomerEmail();
  if ("error" in customer) {
    return NextResponse.json({ error: customer.error }, { status: customer.status });
  }

  let input: z.infer<typeof loanSchema>;
  try {
    input = loanSchema.parse(await request.json());
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError) {
      return NextResponse.json({ error: "Enter a valid amount, term, and loan purpose." }, { status: 400 });
    }
    throw error;
  }

  try {
    const loan = {
      id: randomUUID(),
      ownerEmail: customer.email,
      ...input,
      status: "pending",
      submittedAt: new Date().toISOString(),
    };
    await (await getDatabase()).collection("loans").insertOne(loan);
    return NextResponse.json({ loan }, { status: 201 });
  } catch (error) {
    console.error("Creating loan request failed", error);
    return NextResponse.json({ error: "Could not submit your loan request." }, { status: 500 });
  }
}