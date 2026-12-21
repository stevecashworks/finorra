import { NextResponse } from "next/server";
import { getAdminContextForPermission } from "@/lib/admin-auth";
import { getDatabase } from "@/lib/mongodb";

export async function GET() {
  const admin = await getAdminContextForPermission("audit_logs.view");
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const logs = await (await getDatabase())
      .collection("admin_audit_logs")
      .find({})
      .sort({ createdAt: -1, _id: -1 })
      .limit(100)
      .toArray();
    return NextResponse.json({
      entries: logs.map((entry) => ({
        id: String(entry._id),
        actorEmail: entry.actorEmail,
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId,
        reason: entry.reason,
        previousValue: entry.previousValue,
        newValue: entry.newValue,
        changedFields: Array.isArray(entry.changedFields)
          ? entry.changedFields.filter((field: unknown) => typeof field === "string")
          : [],
        createdAt: entry.createdAt,
      })),
    });
  } catch (error) {
    console.error("Loading admin audit log failed", error);
    return NextResponse.json({ error: "Could not load the audit log." }, { status: 500 });
  }
}
