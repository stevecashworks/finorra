import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { getUserRole } from "@/lib/account";
import { getDatabase } from "@/lib/mongodb";

const mainSchema = z.object({ action: z.literal("make-main") });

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

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ accountId: string }> },
) {
  const customer = await getCustomerEmail();
  if ("error" in customer) {
    return NextResponse.json({ error: customer.error }, { status: customer.status });
  }

  try {
    mainSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid account action." }, { status: 400 });
  }

  const { accountId } = await params;
  try {
    const accounts = (await getDatabase()).collection("accounts");
    const account = await accounts.findOne({ id: accountId, ownerEmail: customer.email });
    if (!account) return NextResponse.json({ error: "Account not found." }, { status: 404 });
    if (account.status && account.status !== "active") {
      return NextResponse.json({ error: "This account is not available for changes." }, { status: 409 });
    }
    await accounts.updateMany(
      { ownerEmail: customer.email, isMain: true },
      { $set: { isMain: false } },
    );
    await accounts.updateOne(
      { id: accountId, ownerEmail: customer.email },
      { $set: { isMain: true } },
    );
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Updating main account failed", error);
    return NextResponse.json({ error: "Could not update your main account." }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ accountId: string }> },
) {
  const customer = await getCustomerEmail();
  if ("error" in customer) {
    return NextResponse.json({ error: customer.error }, { status: customer.status });
  }

  const { accountId } = await params;
  try {
    const accounts = (await getDatabase()).collection("accounts");
    const account = await accounts.findOne({ id: accountId, ownerEmail: customer.email });
    if (!account) return NextResponse.json({ error: "Account not found." }, { status: 404 });
    if (account.status && account.status !== "active") {
      return NextResponse.json({ error: "This account cannot be removed while it is restricted." }, { status: 409 });
    }
    if (account.balance !== 0) {
      return NextResponse.json(
        { error: "An account can only be removed when its balance is exactly zero." },
        { status: 409 },
      );
    }

    const deletion = await accounts.deleteOne({
      id: accountId,
      ownerEmail: customer.email,
      balance: 0,
    });
    if (!deletion.deletedCount) {
      return NextResponse.json({ error: "Account balance changed; refresh and try again." }, { status: 409 });
    }

    if (account.isMain) {
      const nextMain = await accounts
        .find({ ownerEmail: customer.email })
        .sort({ createdAt: 1 })
        .limit(1)
        .next();
      if (nextMain) {
        await accounts.updateOne({ _id: nextMain._id }, { $set: { isMain: true } });
      }
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Removing account failed", error);
    return NextResponse.json({ error: "Could not remove your account." }, { status: 500 });
  }
}