import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveCustomerEmail } from "@/lib/customer-access";
import { getDatabase } from "@/lib/mongodb";
import type { StoredCustomerNotification } from "@/lib/notifications";

const updateSchema = z.union([
  z.object({ id: z.string().min(1) }),
  z.object({ readAll: z.literal(true) }),
]);

export async function GET() {
  const customer = await getActiveCustomerEmail();
  if ("error" in customer) {
    return NextResponse.json({ error: customer.error }, { status: customer.status });
  }

  try {
    const notifications = await (await getDatabase())
      .collection<StoredCustomerNotification>("notifications")
      .find(
        { userEmail: customer.email },
        { projection: { userEmail: 0 } },
      )
      .sort({ createdAt: -1 })
      .toArray();

    return NextResponse.json({
      unreadCount: notifications.filter((notification) => !notification.readAt).length,
      notifications: notifications.map((notification) => notification.type === "admin_announcement"
        ? {
            id: notification._id,
            type: notification.type,
            category: notification.category || "announcement",
            title: notification.title,
            message: notification.message,
            actionLabel: notification.actionLabel,
            actionUrl: notification.actionUrl,
            createdAt: notification.createdAt.toISOString(),
            readAt: notification.readAt?.toISOString() || null,
          }
        : {
            id: notification._id,
            type: notification.type,
            counterpartyName: notification.counterpartyName,
            accountLastFour: notification.accountLastFour || "",
            amountMinor: notification.amountMinor,
            reference: notification.reference,
            reason: notification.reason || "Internal Finorra customer transfer",
            createdAt: notification.createdAt.toISOString(),
            readAt: notification.readAt?.toISOString() || null,
          }),
    });
  } catch (error) {
    console.error("Loading customer notifications failed", error);
    return NextResponse.json({ error: "Could not load your notifications." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const customer = await getActiveCustomerEmail();
  if ("error" in customer) {
    return NextResponse.json({ error: customer.error }, { status: customer.status });
  }

  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Choose a notification to mark as read." }, { status: 400 });
  }

  try {
    const notifications = (await getDatabase()).collection<StoredCustomerNotification>("notifications");
    const readAt = new Date();
    if ("readAll" in parsed.data) {
      await notifications.updateMany(
        { userEmail: customer.email, readAt: null },
        { $set: { readAt } },
      );
    } else {
      await notifications.updateOne(
        { _id: parsed.data.id, userEmail: customer.email, readAt: null },
        { $set: { readAt } },
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Updating customer notifications failed", error);
    return NextResponse.json({ error: "Could not update your notifications." }, { status: 500 });
  }
}
