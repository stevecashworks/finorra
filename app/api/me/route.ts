import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getDatabase } from "@/lib/mongodb";
import { generateAccountNumber, getUserRole } from "@/lib/account";

export async function GET() {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.customerStatus === "suspended") {
    return NextResponse.json({ error: "This account is suspended." }, { status: 403 });
  }

  const email = session.user.email.toLowerCase();
  const role = getUserRole(email);
  if (role === "admin" && session.user.authProvider !== "credentials") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDatabase();
  const users = db.collection("users");
  const user = await users.findOne(
    { email },
    {
      projection: {
        firstName: 1,
        lastName: 1,
        accountNumber: 1,
        applicationStatus: 1,
        balance: 1,
        budgetItems: 1,
        savingsGoals: 1,
        role: 1,
        transactionPinHash: 1,
      },
    },
  );

  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const accountNumber = user.accountNumber || generateAccountNumber();
  const balance =
    typeof user.balance === "number" && Number.isFinite(user.balance) && user.balance >= 0
      ? user.balance
      : 0;
  const budgetItems = Array.isArray(user.budgetItems) ? user.budgetItems : [];
  const savingsGoals = Array.isArray(user.savingsGoals) ? user.savingsGoals : [];
  await users.updateOne(
    { _id: user._id },
    {
      $set: {
        accountNumber,
        role,
        balance,
        budgetItems,
        savingsGoals,
        updatedAt: new Date(),
      },
    },
  );

  return NextResponse.json({
    email,
    image: session.user.image || null,
    firstName: user.firstName || "",
    lastName: user.lastName || "",
    accountNumber,
    applicationStatus: user.applicationStatus || null,
    balance,
    budgetItems,
    savingsGoals,
    transactionPinSet: typeof user.transactionPinHash === "string",
    role,
  });
}
