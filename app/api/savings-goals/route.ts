import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { getUserRole } from "@/lib/account";
import { getDatabase } from "@/lib/mongodb";

const savingsGoalSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    reason: z.string().trim().min(1).max(300),
    targetAmount: z.number().finite().positive().max(100_000_000),
    plannedInitialContribution: z.number().finite().min(0).max(100_000_000),
    frequency: z.enum(["manual", "weekly", "biweekly", "monthly"]),
    plannedContributionAmount: z.number().finite().min(0).max(100_000_000),
  })
  .superRefine((goal, context) => {
    if (goal.plannedInitialContribution > goal.targetAmount) {
      context.addIssue({
        code: "custom",
        message: "Initial contribution cannot be greater than the target amount.",
        path: ["plannedInitialContribution"],
      });
    }
    if (goal.frequency !== "manual" && goal.plannedContributionAmount <= 0) {
      context.addIssue({
        code: "custom",
        message: "Enter a planned contribution for the selected schedule.",
        path: ["plannedContributionAmount"],
      });
    }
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

  let input: z.infer<typeof savingsGoalSchema>;
  try {
    input = savingsGoalSchema.parse(await request.json());
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Please check the savings goal details.", issues: error.flatten() },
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
    const savingsGoal = {
      id: randomUUID(),
      ...input,
      savedAmount: 0,
      createdAt: new Date().toISOString(),
    };
    const update = await users.updateOne({ email }, [
      {
        $set: {
          savingsGoals: {
            $concatArrays: [
              { $cond: [{ $isArray: "$savingsGoals" }, "$savingsGoals", []] },
              { $literal: [savingsGoal] },
            ],
          },
          updatedAt: new Date(),
        },
      },
    ]);
    if (!update.matchedCount) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json({ savingsGoal }, { status: 201 });
  } catch (error) {
    console.error("Creating savings goal failed", error);
    return NextResponse.json(
      { error: "Could not save your savings goal. Please try again." },
      { status: 500 },
    );
  }
}
