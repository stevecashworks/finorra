import { NextResponse } from "next/server";
import {
  escapeRegex,
  getAdminContextForPermission,
  maskAdminEmail,
} from "@/lib/admin-auth";
import { hasAdminPermission } from "@/lib/admin-permissions";
import { getDatabase } from "@/lib/mongodb";

const pageSize = 25;

export async function GET(request: Request) {
  const admin = await getAdminContextForPermission("accounts.view");
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const canViewPii = hasAdminPermission(admin.role, "customers.pii.view");

  const searchParams = new URL(request.url).searchParams;
  const page = Math.max(1, Math.min(100_000, Number(searchParams.get("page")) || 1));
  const search = (searchParams.get("search") || "").trim().slice(0, 100);
  if (search && !canViewPii) {
    return NextResponse.json({ error: "Search by personal information is not authorized." }, { status: 403 });
  }
  const requestedStatus = searchParams.get("status") || "all";
  const statuses = ["active", "restricted", "suspended", "under_review", "closed"];
  if (requestedStatus !== "all" && !statuses.includes(requestedStatus)) {
    return NextResponse.json({ error: "Unsupported account filter." }, { status: 400 });
  }

  try {
    const db = await getDatabase();
    const accounts = db.collection("accounts");
    const filter: Record<string, unknown> = {};
    if (requestedStatus === "active") {
      filter.$or = [{ status: "active" }, { status: { $exists: false } }];
    } else if (requestedStatus !== "all") {
      filter.status = requestedStatus;
    }

    if (search) {
      const term = new RegExp(escapeRegex(search), "i");
      const matchingOwners = await db
        .collection("users")
        .find(
          { $or: [{ firstName: term }, { lastName: term }] },
          { projection: { email: 1 }, limit: 500 },
        )
        .toArray();
      const searchConditions = [
        { ownerEmail: term },
        { accountNumber: term },
        { name: term },
        { ownerEmail: { $in: matchingOwners.map((user) => user.email) } },
      ];
      filter.$and = [
        ...(filter.$or ? [{ $or: filter.$or as Record<string, unknown>[] }] : []),
        { $or: searchConditions },
      ];
      delete filter.$or;
    }

    const [total, records] = await Promise.all([
      accounts.countDocuments(filter),
      accounts
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .toArray(),
    ]);
    const emails = [...new Set(records.map((record) => record.ownerEmail).filter(Boolean))];
    const owners = await db
      .collection("users")
      .find(
        { email: { $in: emails } },
        { projection: { email: 1, firstName: 1, lastName: 1 } },
      )
      .toArray();
    const ownerByEmail = new Map(owners.map((owner) => [
      owner.email,
      [owner.firstName, owner.lastName].filter(Boolean).join(" "),
    ]));

    return NextResponse.json({
      accounts: records.map((record) => ({
        id: record.id,
        name: record.name || "Account",
        type: record.type || "checking",
        maskedAccountNumber: record.accountNumber
          ? `•••• ${String(record.accountNumber).slice(-4)}`
          : "—",
        balance: typeof record.balance === "number" && Number.isFinite(record.balance) ? record.balance : 0,
        status: statuses.includes(record.status) ? record.status : "active",
        isMain: Boolean(record.isMain),
        createdAt: record.createdAt || null,
        ownerEmail: canViewPii
          ? record.ownerEmail || ""
          : record.ownerEmail ? maskAdminEmail(String(record.ownerEmail)) : "",
        ownerName: canViewPii
          ? ownerByEmail.get(record.ownerEmail) || "Customer"
          : "Customer",
      })),
      page,
      pageSize,
      total,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
    });
  } catch (error) {
    console.error("Loading admin account directory failed", error);
    return NextResponse.json({ error: "Could not load account records." }, { status: 500 });
  }
}
