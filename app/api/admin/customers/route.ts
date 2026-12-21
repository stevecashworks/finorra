import { NextResponse } from "next/server";
import {
  escapeRegex,
  getAdminContextForPermission,
  maskAdminEmail,
  maskAdminPhone,
} from "@/lib/admin-auth";
import { hasAdminPermission } from "@/lib/admin-permissions";
import { getDatabase } from "@/lib/mongodb";

const pageSize = 25;

export async function GET(request: Request) {
  const admin = await getAdminContextForPermission("customers.view");
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const canViewPii = hasAdminPermission(admin.role, "customers.pii.view");

  const searchParams = new URL(request.url).searchParams;
  const page = Math.max(1, Math.min(100_000, Number(searchParams.get("page")) || 1));
  const search = (searchParams.get("search") || "").trim().slice(0, 100);
  if (search && !canViewPii) {
    return NextResponse.json({ error: "Search by personal information is not authorized." }, { status: 403 });
  }
  const status = searchParams.get("status") || "all";
  const filter: Record<string, unknown> = {
    email: { $nin: (process.env.ADMIN_EMAILS || "").split(",").map((value) => value.trim().toLowerCase()).filter(Boolean) },
  };

  if (status === "active" || status === "suspended" || status === "review") {
    filter.customerStatus = status;
  } else if (status === "applications") {
    filter.applicationStatus = "received";
  } else if (status !== "all") {
    return NextResponse.json({ error: "Unsupported customer filter." }, { status: 400 });
  }

  if (search) {
    const term = new RegExp(escapeRegex(search), "i");
    filter.$or = [
      { firstName: term },
      { lastName: term },
      { email: term },
      { phone: term },
      { accountNumber: term },
    ];
  }

  try {
    const users = (await getDatabase()).collection("users");
    const [total, records] = await Promise.all([
      users.countDocuments(filter),
      users
        .find(filter, {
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
          },
        })
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .toArray(),
    ]);

    return NextResponse.json({
      customers: records.map((customer) => ({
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
        customerStatus: customer.customerStatus === "suspended" ? "suspended" : customer.customerStatus === "review" ? "review" : "active",
        createdAt: customer.createdAt || null,
      })),
      page,
      pageSize,
      total,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
    });
  } catch (error) {
    console.error("Loading admin customer directory failed", error);
    return NextResponse.json({ error: "Could not load customer records." }, { status: 500 });
  }
}
