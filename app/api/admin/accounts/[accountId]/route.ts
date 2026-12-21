import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getAdminContext,
  getAdminContextForPermission,
  maskAdminEmail,
  maskAdminPhone,
} from "@/lib/admin-auth";
import { hasAdminPermission } from "@/lib/admin-permissions";
import { sendAdminAnnouncementEmails } from "@/lib/email";
import { createAdminAnnouncementNotification, type AdminAnnouncementNotification } from "@/lib/notifications";
import { toMinorUnits } from "@/lib/ledger";
import { getDatabase } from "@/lib/mongodb";

const pageSize = 25;
const accountStatuses = ["active", "restricted", "suspended", "under_review", "closed"];

const statusSchema = z.object({
  status: z.enum(["active", "restricted", "suspended", "under_review", "closed"]),
  reason: z.string().trim().min(8).max(500),
});

const transitions: Record<string, string[]> = {
  active: ["restricted", "suspended", "under_review", "closed"],
  restricted: ["active", "suspended", "under_review", "closed"],
  suspended: ["active", "restricted", "closed"],
  under_review: ["active", "restricted", "suspended", "closed"],
  closed: [],
};

export async function GET(
  request: Request,
  { params }: { params: Promise<{ accountId: string }> },
) {
  const admin = await getAdminContextForPermission("accounts.view");
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { accountId } = await params;
  const searchParams = new URL(request.url).searchParams;
  const page = Math.max(1, Math.min(100_000, Number(searchParams.get("page")) || 1));
  const canViewPii = hasAdminPermission(admin.role, "customers.pii.view");
  const canViewLedger = hasAdminPermission(admin.role, "ledger.view");

  try {
    const db = await getDatabase();
    const record = await db.collection("accounts").findOne({ id: accountId });
    if (!record) {
      return NextResponse.json({ error: "Account record not found." }, { status: 404 });
    }

    let balanceMinor: number;
    try {
      balanceMinor = record.ledgerEnabled === true
        ? record.ledgerBalanceMinor
        : toMinorUnits(record.balance, "Stored account balance");
    } catch {
      return NextResponse.json(
        { error: "Account balance data is invalid and requires reconciliation." },
        { status: 409 },
      );
    }
    if (!Number.isSafeInteger(balanceMinor)) {
      return NextResponse.json(
        { error: "Account balance data is invalid and requires reconciliation." },
        { status: 409 },
      );
    }

    const ownerEmail = typeof record.ownerEmail === "string" ? record.ownerEmail : "";
    const adminEmails = (process.env.ADMIN_EMAILS || "")
      .split(",")
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean);
    const owner = ownerEmail
      ? await db.collection("users").findOne(
          { $and: [{ email: ownerEmail }, { email: { $nin: adminEmails } }] },
          {
            projection: {
              firstName: 1,
              lastName: 1,
              email: 1,
              phone: 1,
              dob: 1,
              citizenship: 1,
              address: 1,
              address2: 1,
              country: 1,
              city: 1,
              state: 1,
              zip: 1,
              applicationStatus: 1,
              emailVerifiedAt: 1,
              customerStatus: 1,
              createdAt: 1,
            },
          },
        )
      : null;

    let transactionResult = {
      transactions: [] as {
        id: string;
        reference: string;
        kind: string;
        status: string;
        currency: string;
        side: string;
        amountMinor: number | null;
        actorEmail: string;
        reason: string;
        createdAt: Date | null;
      }[],
      page,
      pageSize,
      total: 0,
      pageCount: 1,
    };

    if (canViewLedger) {
      const journals = db.collection("ledger_journals");
      const filter = { status: "posted", "entries.accountId": accountId };
      const [total, records] = await Promise.all([
        journals.countDocuments(filter),
        journals
          .find(filter)
          .sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * pageSize)
          .limit(pageSize)
          .toArray(),
      ]);
      const hasInvalidEntry = records.some((journal) => {
        const accountEntries = Array.isArray(journal.entries)
          ? journal.entries.filter(
              (item: Record<string, unknown>) => item.accountId === accountId,
            )
          : [];
        return (
          accountEntries.length !== 1 ||
          (accountEntries[0]?.side !== "debit" && accountEntries[0]?.side !== "credit") ||
          typeof accountEntries[0]?.amountMinor !== "number" ||
          !Number.isSafeInteger(accountEntries[0].amountMinor) ||
          accountEntries[0].amountMinor <= 0
        );
      });
      if (hasInvalidEntry) {
        return NextResponse.json(
          { error: "Account ledger history contains an invalid entry and requires reconciliation." },
          { status: 409 },
        );
      }
      transactionResult = {
        transactions: records.map((journal) => {
          const entry = Array.isArray(journal.entries)
            ? journal.entries.find(
                (item: Record<string, unknown>) => item.accountId === accountId,
              )
            : null;
          return {
            id: String(journal.id || journal._id),
            reference: String(journal.reference || journal.id || journal._id),
            kind: String(journal.kind || "unknown"),
            status: String(journal.status || "unknown"),
            currency: String(journal.currency || "USD"),
            side: entry?.side === "debit" ? "debit" : "credit",
            amountMinor: typeof entry?.amountMinor === "number" &&
              Number.isSafeInteger(entry.amountMinor)
              ? entry.amountMinor
              : null,
            actorEmail: String(journal.actorEmail || ""),
            reason: String(journal.reason || ""),
            createdAt: journal.createdAt instanceof Date ? journal.createdAt : null,
          };
        }),
        page,
        pageSize,
        total,
        pageCount: Math.max(1, Math.ceil(total / pageSize)),
      };
    }

    const status =
      typeof record.status === "string" && accountStatuses.includes(record.status)
        ? record.status
        : "active";
    return NextResponse.json({
      account: {
        id: accountId,
        name: typeof record.name === "string" ? record.name : "Account",
        type: typeof record.type === "string" ? record.type : "checking",
        accountNumber: record.accountNumber
          ? canViewPii
            ? String(record.accountNumber)
            : `•••• ${String(record.accountNumber).slice(-4)}`
          : "",
        balanceMinor,
        currency: typeof record.currency === "string" ? record.currency : "USD",
        status,
        isMain: Boolean(record.isMain),
        createdAt: record.createdAt || null,
        updatedAt: record.updatedAt || null,
        ledgerEnabled: record.ledgerEnabled === true,
        ledgerEnabledAt: record.ledgerEnabledAt || null,
      },
      owner: owner
        ? {
            id: hasAdminPermission(admin.role, "customers.view")
              ? String(owner._id)
              : "",
            name: canViewPii
              ? [owner.firstName, owner.lastName].filter(Boolean).join(" ") || "Name not provided"
              : "Customer",
            email: canViewPii
              ? String(owner.email || "")
              : owner.email ? maskAdminEmail(String(owner.email)) : "",
            phone: canViewPii
              ? String(owner.phone || "")
              : owner.phone ? maskAdminPhone(String(owner.phone)) : "",
            dob: canViewPii ? owner.dob || "" : "",
            citizenship: canViewPii ? owner.citizenship || "" : "",
            address: canViewPii
              ? [owner.address, owner.address2, owner.city, owner.state, owner.zip, owner.country]
                  .filter(Boolean)
                  .join(", ")
              : "",
            applicationStatus: String(owner.applicationStatus || "not submitted"),
            emailVerified: owner.emailVerifiedAt instanceof Date,
            customerStatus: String(owner.customerStatus || "active"),
            createdAt: owner.createdAt || null,
          }
        : null,
      canViewPii,
      canViewLedger,
      ...transactionResult,
    });
  } catch (error) {
    console.error("Loading admin account detail failed", error);
    return NextResponse.json({ error: "Could not load account details." }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ accountId: string }> },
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
    input.status === "closed"
      ? "accounts.close"
      : input.status === "active"
        ? "accounts.reactivate"
        : "accounts.restrict";
  if (!(await getAdminContextForPermission(permission))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { accountId } = await params;

  try {
    const db = await getDatabase();
    const accounts = db.collection("accounts");
    const account = await accounts.findOne({ id: accountId });
    if (!account) return NextResponse.json({ error: "Account record not found." }, { status: 404 });
    const previousStatus = transitions[account.status] ? account.status : "active";
    if (previousStatus === input.status) {
      return NextResponse.json({ error: "Account already has that status." }, { status: 409 });
    }
    if (!transitions[previousStatus].includes(input.status)) {
      return NextResponse.json({ error: "That account status transition is not permitted." }, { status: 409 });
    }
    if (input.status === "closed" && account.balance !== 0) {
      return NextResponse.json(
        { error: "An account can only be closed when its recorded balance is zero." },
        { status: 409 },
      );
    }

    const currentStatusFilter =
      account.status === undefined
        ? { status: { $exists: false } }
        : { status: account.status };
    const update = await accounts.updateOne(
      { _id: account._id, ...currentStatusFilter },
      { $set: { status: input.status, statusUpdatedAt: new Date() } },
    );
    if (!update.modifiedCount) {
      return NextResponse.json({ error: "Account status changed; refresh and try again." }, { status: 409 });
    }

    let auditWarning: string | undefined;
    try {
      await db.collection("admin_audit_logs").insertOne({
        actorEmail: admin.email,
        action: "account.status.changed",
        resourceType: "account",
        resourceId: accountId,
        reason: input.reason,
        previousValue: previousStatus,
        newValue: input.status,
        createdAt: new Date(),
      });
    } catch (error) {
      console.error("Account status changed but audit logging failed", error);
      auditWarning = "The account status changed, but the audit record could not be saved. Contact an administrator.";
    }

    let notificationWarning: string | undefined;
    let emailWarning: string | undefined;
    const disabled = input.status === "suspended";
    const reenabled = previousStatus === "suspended" && input.status === "active";
    if (disabled || reenabled) {
      const ownerEmail = typeof account.ownerEmail === "string"
        ? account.ownerEmail.trim().toLowerCase()
        : "";
      let ownerName = "";
      if (ownerEmail) {
        try {
          const owner = await db.collection("users").findOne(
            { email: ownerEmail },
            { projection: { firstName: 1, lastName: 1 } },
          );
          ownerName = [owner?.firstName, owner?.lastName]
            .filter((name): name is string => typeof name === "string" && Boolean(name.trim()))
            .join(" ");
        } catch (error) {
          console.error("Account status changed but customer name lookup failed", error);
          notificationWarning = "The account status changed, but customer details could not be loaded.";
        }
      }
      const title = disabled ? "Your account has been disabled" : "Your account has been re-enabled";
      const message = disabled
        ? `Your Finorra account${account.name ? `, ${String(account.name)}` : ""} has been disabled. Transactions from this account are blocked while it is disabled. If you think this is a mistake, contact Finorra support.`
        : `Your Finorra account${account.name ? `, ${String(account.name)}` : ""} has been re-enabled. You can now use it for transactions.`;
      const actionLabel = disabled ? "Contact chat support" : "Open support chat";

      if (ownerEmail) {
        try {
          await db.collection<AdminAnnouncementNotification>("notifications").insertOne(
            createAdminAnnouncementNotification({
              id: `account-status:${accountId}:${randomUUID()}`,
              userEmail: ownerEmail,
              title,
              message,
              category: "account_status",
              actionLabel,
              actionUrl: "/dashboard/support",
              createdAt: new Date(),
            }),
          );
        } catch (error) {
          console.error("Account status changed but customer notification creation failed", error);
          notificationWarning = [
            notificationWarning,
            "The account status changed, but its dashboard notification could not be created.",
          ].filter(Boolean).join(" ");
        }

        try {
          const emailResult = await sendAdminAnnouncementEmails({
            recipients: [{ email: ownerEmail, firstName: ownerName || "there" }],
            title,
            message,
            actionLabel,
            actionUrl: new URL("/dashboard/support", process.env.AUTH_URL || new URL(request.url).origin).toString(),
          });
          if (emailResult.failedCount) {
            emailWarning = "The account status changed, but the email alert could not be delivered.";
          }
        } catch (error) {
          console.error("Sending account status alert email failed", error);
          emailWarning = "The account status changed, but the email alert could not be sent.";
        }
      } else {
        notificationWarning = "The account status changed, but no account holder email is on file.";
      }
    }

    return NextResponse.json({ status: input.status, auditWarning, notificationWarning, emailWarning });
  } catch (error) {
    console.error("Updating account status failed", error);
    return NextResponse.json({ error: "Could not update account status." }, { status: 500 });
  }
}
