import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveCustomerEmail } from "@/lib/customer-access";
import { getDatabase } from "@/lib/mongodb";
import type { SavedBeneficiaryDocument } from "@/lib/beneficiaries";

const beneficiarySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("transfer"),
    name: z.string().trim().min(1).max(80),
    accountNumber: z.string().regex(/^\d{10}$/),
  }),
  z.object({
    kind: z.literal("bill"),
    name: z.string().trim().min(1).max(80),
    service: z.enum(["Electricity", "Water", "Gas", "Internet"]),
    billReference: z.string().trim().min(1).max(64),
  }),
  z.object({
    kind: z.literal("data"),
    name: z.string().trim().min(1).max(80),
    phoneNumber: z.string().regex(/^\d{10,15}$/),
  }),
]);

const deleteSchema = z.object({ id: z.string().uuid() });

function serializeBeneficiary(beneficiary: SavedBeneficiaryDocument) {
  return { ...beneficiary, createdAt: beneficiary.createdAt.toISOString() };
}

export async function GET() {
  const customer = await getActiveCustomerEmail();
  if ("error" in customer) {
    return NextResponse.json({ error: customer.error }, { status: customer.status });
  }

  try {
    const user = await (await getDatabase()).collection("users").findOne(
      { email: customer.email },
      { projection: { beneficiaries: 1 } },
    );
    if (!user) return NextResponse.json({ error: "User not found." }, { status: 404 });
    const beneficiaries = Array.isArray(user.beneficiaries)
      ? user.beneficiaries
          .filter((beneficiary) => beneficiary && typeof beneficiary.id === "string")
          .map(serializeBeneficiary)
      : [];
    return NextResponse.json({ beneficiaries });
  } catch (error) {
    console.error("Loading saved beneficiaries failed", error);
    return NextResponse.json({ error: "Could not load saved beneficiaries." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const customer = await getActiveCustomerEmail();
  if ("error" in customer) {
    return NextResponse.json({ error: customer.error }, { status: customer.status });
  }

  const parsed = beneficiarySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter valid details to save this beneficiary." }, { status: 400 });
  }

  try {
    const users = (await getDatabase()).collection("users");
    const user = await users.findOne(
      { email: customer.email },
      { projection: { _id: 1, beneficiaries: 1 } },
    );
    if (!user) return NextResponse.json({ error: "User not found." }, { status: 404 });
    const existing = Array.isArray(user.beneficiaries)
      ? user.beneficiaries as SavedBeneficiaryDocument[]
      : [];
    if (existing.length >= 50) {
      return NextResponse.json({ error: "You can save up to 50 beneficiaries." }, { status: 409 });
    }

    const duplicate = existing.some((beneficiary) => {
      if (beneficiary.kind !== parsed.data.kind) return false;
      if (beneficiary.kind === "transfer" && parsed.data.kind === "transfer") {
        return beneficiary.accountNumber === parsed.data.accountNumber;
      }
      if (beneficiary.kind === "bill" && parsed.data.kind === "bill") {
        return beneficiary.service === parsed.data.service &&
          beneficiary.billReference.toLowerCase() === parsed.data.billReference.toLowerCase();
      }
      return beneficiary.kind === "data" &&
        parsed.data.kind === "data" &&
        beneficiary.phoneNumber === parsed.data.phoneNumber;
    });
    if (duplicate) {
      return NextResponse.json({ error: "This beneficiary is already saved." }, { status: 409 });
    }

    const beneficiary = {
      ...parsed.data,
      id: randomUUID(),
      createdAt: new Date(),
    } as SavedBeneficiaryDocument;
    const expectedBeneficiaries = Array.isArray(user.beneficiaries)
      ? { beneficiaries: user.beneficiaries }
      : { beneficiaries: { $exists: false } };
    const updated = await users.updateOne(
      { _id: user._id, ...expectedBeneficiaries },
      { $set: { beneficiaries: [...existing, beneficiary] } },
    );
    if (!updated.modifiedCount) {
      return NextResponse.json({ error: "Could not save this beneficiary for your account." }, { status: 409 });
    }
    return NextResponse.json(
      { beneficiary: serializeBeneficiary(beneficiary) },
      { status: 201 },
    );
  } catch (error) {
    console.error("Saving customer beneficiary failed", error);
    return NextResponse.json({ error: "Could not save this beneficiary." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const customer = await getActiveCustomerEmail();
  if ("error" in customer) {
    return NextResponse.json({ error: customer.error }, { status: customer.status });
  }

  const parsed = deleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Choose a saved beneficiary to remove." }, { status: 400 });
  }

  try {
    const users = (await getDatabase()).collection("users");
    const user = await users.findOne(
      { email: customer.email },
      { projection: { beneficiaries: 1 } },
    );
    if (!user) return NextResponse.json({ error: "User not found." }, { status: 404 });
    const existing = Array.isArray(user.beneficiaries)
      ? user.beneficiaries as SavedBeneficiaryDocument[]
      : [];
    if (!existing.some((beneficiary) => beneficiary.id === parsed.data.id)) {
      return NextResponse.json({ error: "That saved beneficiary could not be found." }, { status: 404 });
    }
    const expectedBeneficiaries = Array.isArray(user.beneficiaries)
      ? { beneficiaries: user.beneficiaries }
      : { beneficiaries: { $exists: false } };
    const result = await users.updateOne(
      { email: customer.email, ...expectedBeneficiaries },
      { $set: { beneficiaries: existing.filter((beneficiary) => beneficiary.id !== parsed.data.id) } },
    );
    if (!result.modifiedCount) {
      return NextResponse.json({ error: "That saved beneficiary could not be found." }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Removing saved customer beneficiary failed", error);
    return NextResponse.json({ error: "Could not remove this beneficiary." }, { status: 500 });
  }
}
