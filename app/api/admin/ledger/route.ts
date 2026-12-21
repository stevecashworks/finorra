import { NextResponse } from "next/server";
import { getAdminContextForPermission, escapeRegex } from "@/lib/admin-auth";
import { getDatabase } from "@/lib/mongodb";

const pageSize = 25;

export async function GET(request: Request) {
  const admin = await getAdminContextForPermission("ledger.view");
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const params = new URL(request.url).searchParams;
  const page = Math.max(1, Math.min(100_000, Number(params.get("page")) || 1));
  const search = (params.get("search") || "").trim().slice(0, 100);
  const filter: Record<string, unknown> = {};
  if (search) {
    const term = new RegExp(escapeRegex(search), "i");
    filter.$or = [
      { reference: term },
      { accountId: term },
      { idempotencyKey: term },
    ];
  }

  try {
    const journals = (await getDatabase()).collection("ledger_journals");
    const [total, records] = await Promise.all([
      journals.countDocuments(filter),
      journals
        .find(filter, {
          projection: {
            id: 1,
            reference: 1,
            kind: 1,
            status: 1,
            currency: 1,
            amountMinor: 1,
            accountId: 1,
            actorEmail: 1,
            reason: 1,
            createdAt: 1,
            entries: 1,
          },
        })
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .toArray(),
    ]);

    return NextResponse.json({
      journals: records.map((record) => ({
        id: String(record.id || record._id),
        reference: String(record.reference || record.id || record._id),
        kind: String(record.kind || "unknown"),
        status: String(record.status || "unknown"),
        currency: String(record.currency || "USD"),
        amountMinor: Number.isSafeInteger(record.amountMinor) ? record.amountMinor : null,
        accountId: String(record.accountId || ""),
        actorEmail: String(record.actorEmail || ""),
        reason: String(record.reason || ""),
        createdAt: record.createdAt || null,
        entries: Array.isArray(record.entries)
          ? record.entries.map((entry: Record<string, unknown>) => ({
              accountId: String(entry.accountId || ""),
              side: entry.side === "debit" ? "debit" : "credit",
              amountMinor: Number.isSafeInteger(entry.amountMinor) ? entry.amountMinor : null,
            }))
          : [],
      })),
      page,
      pageSize,
      total,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
    });
  } catch (error) {
    console.error("Loading admin ledger failed", error);
    return NextResponse.json({ error: "Could not load ledger journals." }, { status: 500 });
  }
}
