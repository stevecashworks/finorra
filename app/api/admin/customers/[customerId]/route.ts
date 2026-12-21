import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getAdminContext,
  getAdminContextForPermission,
  maskAdminEmail,
  maskAdminPhone,
} from "@/lib/admin-auth";
import { hasAdminPermission } from "@/lib/admin-permissions";
import {
  customerProfileUpdateSchema,
  identityProfileFields,
  type CustomerProfileField,
} from "@/lib/admin-customer-profile";
import { toMinorUnits } from "@/lib/ledger";
import { getDatabase } from "@/lib/mongodb";

const statusSchema = z.object({
  status: z.enum(["active", "suspended", "review"]),
  reason: z.string().trim().min(8).max(500),
});

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ customerId: string }> },
) {
  const admin = await getAdminContextForPermission("customers.view");
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const canViewPii = hasAdminPermission(admin.role, "customers.pii.view");
  const canEditProfile = hasAdminPermission(admin.role, "customers.update");
  const canManageIdentity = hasAdminPermission(admin.role, "customers.identity.manage");
  const canViewAccounts = hasAdminPermission(admin.role, "accounts.view");

  const { customerId } = await params;
  if (!mongoose.Types.ObjectId.isValid(customerId)) {
    return NextResponse.json({ error: "Customer record not found." }, { status: 404 });
  }

  try {
    const adminEmails = (process.env.ADMIN_EMAILS || "")
      .split(",")
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean);
    const db = await getDatabase();
    const customer = await db.collection("users").findOne(
      {
        _id: new mongoose.Types.ObjectId(customerId),
        email: { $nin: adminEmails },
        adminRole: { $exists: false },
      },
      {
        projection: {
          firstName: 1,
          lastName: 1,
          email: 1,
          phone: 1,
          accountNumber: 1,
          applicationStatus: 1,
          emailVerifiedAt: 1,
          createdAt: 1,
          customerStatus: 1,
          dob: 1,
          citizenship: 1,
          address: 1,
          address2: 1,
          country: 1,
          city: 1,
          state: 1,
          zip: 1,
          employment: 1,
          income: 1,
          idType: 1,
          idNumber: 1,
          ssnLast4: 1,
        },
      },
    );
    if (!customer) return NextResponse.json({ error: "Customer record not found." }, { status: 404 });

    const accountRecords = canViewAccounts && typeof customer.email === "string"
      ? await db.collection("accounts")
          .find(
            { ownerEmail: customer.email },
            {
              projection: {
                id: 1,
                name: 1,
                type: 1,
                accountNumber: 1,
                balance: 1,
                ledgerBalanceMinor: 1,
                ledgerEnabled: 1,
                currency: 1,
                status: 1,
                createdAt: 1,
              },
            },
          )
          .sort({ isMain: -1, createdAt: 1 })
          .toArray()
      : [];
    const accounts = accountRecords.map((account) => {
      const balanceMinor = account.ledgerEnabled === true
        ? account.ledgerBalanceMinor
        : toMinorUnits(account.balance, "Stored account balance");
      if (!Number.isSafeInteger(balanceMinor) || balanceMinor < 0) {
        throw new Error(`Account ${String(account.id)} has an invalid balance projection.`);
      }
      return {
        id: String(account.id),
        name: typeof account.name === "string" ? account.name : "Account",
        type: typeof account.type === "string" ? account.type : "checking",
        maskedAccountNumber: account.accountNumber
          ? `•••• ${String(account.accountNumber).slice(-4)}`
          : "—",
        balanceMinor,
        currency: typeof account.currency === "string" ? account.currency : "USD",
        status: typeof account.status === "string" ? account.status : "active",
        createdAt: account.createdAt || null,
      };
    });

    return NextResponse.json({
      customer: {
        id: String(customer._id),
        firstName: canViewPii ? customer.firstName || "" : "Customer",
        lastName: canViewPii ? customer.lastName || "" : "",
        email: canViewPii ? customer.email : maskAdminEmail(String(customer.email || "")),
        phone: canViewPii
          ? customer.phone || ""
          : customer.phone ? maskAdminPhone(String(customer.phone)) : "",
        maskedAccountNumber: customer.accountNumber
          ? `•••• ${String(customer.accountNumber).slice(-4)}`
          : "—",
        applicationStatus: customer.applicationStatus || "not submitted",
        emailVerified: customer.emailVerifiedAt instanceof Date,
        customerStatus: customer.customerStatus === "suspended" || customer.customerStatus === "review"
          ? customer.customerStatus
          : "active",
        createdAt: customer.createdAt || null,
        dob: canViewPii ? customer.dob || "" : "",
        citizenship: canViewPii ? customer.citizenship || "" : "",
        address: canViewPii ? customer.address || "" : "",
        address2: canViewPii ? customer.address2 || "" : "",
        country: canViewPii ? customer.country || "" : "",
        city: canViewPii ? customer.city || "" : "",
        state: canViewPii ? customer.state || "" : "",
        zip: canViewPii ? customer.zip || "" : "",
        employment: canViewPii ? customer.employment || "" : "",
        income: canViewPii ? customer.income || "" : "",
        idType: canManageIdentity ? customer.idType || "" : "",
        idNumber: canManageIdentity ? customer.idNumber || "" : "",
        hasSsnLast4: canManageIdentity && Boolean(customer.ssnLast4),
      },
      accounts,
      canEditProfile,
      canManageIdentity,
      canViewAccounts,
    });
  } catch (error) {
    console.error("Loading admin customer profile failed", error);
    return NextResponse.json({ error: "Could not load customer profile." }, { status: 500 });
  }
}

class CustomerProfileUpdateError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "CustomerProfileUpdateError";
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ customerId: string }> },
) {
  const admin = await getAdminContext();
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsedInput = customerProfileUpdateSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsedInput.success) {
    return NextResponse.json(
      { error: "Provide valid customer details and an audit reason of at least 8 characters." },
      { status: 400 },
    );
  }

  const fields = parsedInput.data.fields;
  const submittedFields = Object.keys(fields) as CustomerProfileField[];
  const hasIdentityChanges = submittedFields.some((field) => identityProfileFields.has(field));
  const hasProfileChanges = submittedFields.some((field) => !identityProfileFields.has(field));
  if (
    (hasProfileChanges && !hasAdminPermission(admin.role, "customers.update")) ||
    (hasIdentityChanges && !hasAdminPermission(admin.role, "customers.identity.manage"))
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { customerId } = await params;
  if (!mongoose.Types.ObjectId.isValid(customerId)) {
    return NextResponse.json({ error: "Customer record not found." }, { status: 404 });
  }
  const adminEmails = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  try {
    const db = await getDatabase();
    const users = db.collection("users");
    const session = await mongoose.startSession();
    let updatedFields: CustomerProfileField[] = [];
    try {
      await session.withTransaction(async () => {
        const customer = await users.findOne(
          {
            _id: new mongoose.Types.ObjectId(customerId),
            email: { $nin: adminEmails },
            adminRole: { $exists: false },
          },
          { projection: { ...Object.fromEntries(submittedFields.map((field) => [field, 1])), updatedAt: 1 }, session },
        );
        if (!customer) {
          throw new CustomerProfileUpdateError("Customer record not found.", 404);
        }

        const updates: Partial<Record<CustomerProfileField, string>> = {};
        for (const field of submittedFields) {
          const value = fields[field];
          if (value === undefined || (field === "ssnLast4" && value === "")) continue;
          const currentValue = typeof customer[field] === "string" ? customer[field] : "";
          if (currentValue !== value) updates[field] = value;
        }
        updatedFields = Object.keys(updates) as CustomerProfileField[];
        if (!updatedFields.length) {
          throw new CustomerProfileUpdateError("No customer details were changed.", 409);
        }

        const now = new Date();
        const currentVersion = customer.updatedAt === undefined
          ? { updatedAt: { $exists: false } }
          : { updatedAt: customer.updatedAt };
        const result = await users.updateOne(
          {
            _id: customer._id,
            email: { $nin: adminEmails },
            adminRole: { $exists: false },
            ...currentVersion,
          },
          { $set: { ...updates, updatedAt: now } },
          { session },
        );
        if (!result.modifiedCount) {
          throw new CustomerProfileUpdateError(
            "Customer details changed while you were editing. Reload and try again.",
            409,
          );
        }

        await db.collection("admin_audit_logs").insertOne(
          {
            actorEmail: admin.email,
            action: "customer.profile.updated",
            resourceType: "customer",
            resourceId: customerId,
            changedFields: updatedFields,
            reason: parsedInput.data.reason,
            createdAt: now,
          },
          { session },
        );
      });
    } finally {
      await session.endSession();
    }

    return NextResponse.json({ updatedFields });
  } catch (error) {
    if (error instanceof CustomerProfileUpdateError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Updating admin customer profile failed", error);
    return NextResponse.json({ error: "Could not update customer details." }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ customerId: string }> },
) {
  const admin = await getAdminContext();
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  let input: z.infer<typeof statusSchema>;
  try {
    input = statusSchema.parse(await request.json());
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError) {
      return NextResponse.json(
        { error: "Choose a valid status and provide a reason of at least 8 characters." },
        { status: 400 },
      );
    }
    throw error;
  }

  const permission =
    input.status === "suspended"
      ? "customers.suspend"
      : input.status === "active"
        ? "customers.reactivate"
        : "customers.flag";
  if (!(await getAdminContextForPermission(permission))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { customerId } = await params;
  if (!mongoose.Types.ObjectId.isValid(customerId)) {
    return NextResponse.json({ error: "Customer record not found." }, { status: 404 });
  }

  const adminEmails = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  try {
    const db = await getDatabase();
    const users = db.collection("users");
    const customer = await users.findOne(
      {
        _id: new mongoose.Types.ObjectId(customerId),
        email: { $nin: adminEmails },
        adminRole: { $exists: false },
      },
      { projection: { email: 1, customerStatus: 1 } },
    );
    if (!customer) return NextResponse.json({ error: "Customer record not found." }, { status: 404 });

    const previousStatus =
      customer.customerStatus === "suspended" || customer.customerStatus === "review"
        ? customer.customerStatus
        : "active";
    if (previousStatus === input.status) {
      return NextResponse.json({ error: "Customer already has that status." }, { status: 409 });
    }

    const currentStatusFilter =
      customer.customerStatus === undefined
        ? { customerStatus: { $exists: false } }
        : { customerStatus: customer.customerStatus };
    const update = await users.updateOne(
      { _id: customer._id, adminRole: { $exists: false }, ...currentStatusFilter },
      { $set: { customerStatus: input.status, updatedAt: new Date() } },
    );
    if (!update.modifiedCount) {
      return NextResponse.json({ error: "Customer status changed; refresh and try again." }, { status: 409 });
    }

    try {
      await db.collection("admin_audit_logs").insertOne({
        actorEmail: admin.email,
        action: "customer.status.changed",
        resourceType: "customer",
        resourceId: customerId,
        reason: input.reason,
        previousValue: previousStatus,
        newValue: input.status,
        createdAt: new Date(),
      });
    } catch (error) {
      console.error("Customer status changed but audit logging failed", error);
      return NextResponse.json(
        { error: "Customer status changed, but the audit record could not be saved. Contact an administrator." },
        { status: 500 },
      );
    }

    return NextResponse.json({ status: input.status });
  } catch (error) {
    console.error("Updating customer status failed", error);
    return NextResponse.json({ error: "Could not update customer status." }, { status: 500 });
  }
}
