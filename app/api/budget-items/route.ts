import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { getUserRole } from "@/lib/account";
import { getDatabase } from "@/lib/mongodb";

const budgetItemSchema = z.object({
  name: z.string().trim().min(1).max(80),
  category: z.string().trim().min(1).max(40),
  monthlyLimit: z.number().finite().positive().max(100_000_000),
});

export async function POST(request: Request) {
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (getUserRole(email) !== "customer") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (session?.user.customerStatus === "suspended") {
    return NextResponse.json({ error: "This account is suspended." }, { status: 403 });
  }

  let input: z.infer<typeof budgetItemSchema>;
  try {
    input = budgetItemSchema.parse(await request.json());
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Please enter a name, category, and valid monthly limit.", issues: error.flatten() },
        { status: 400 },
      );
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
    }
    throw error;
  }

  try {
    const users = (await getDatabase()).collection("users");
    const budgetItem = {
      id: randomUUID(),
      ...input,
      createdAt: new Date().toISOString(),
    };
    const update = await users.updateOne({ email }, [
      {
        $set: {
          budgetItems: {
            $concatArrays: [
              { $cond: [{ $isArray: "$budgetItems" }, "$budgetItems", []] },
              { $literal: [budgetItem] },
            ],
          },
          updatedAt: new Date(),
        },
      },
    ]);
    if (!update.matchedCount) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json({ budgetItem }, { status: 201 });
  } catch (error) {
    console.error("Creating budget item failed", error);
    return NextResponse.json(
      { error: "Could not save your budget item. Please try again." },
      { status: 500 },
    );
  }
}
