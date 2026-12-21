import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { escapeRegex, getAdminContextForPermission } from "@/lib/admin-auth";
import { isRequestFromSameOrigin } from "@/lib/gmail-oauth";
import { getDatabase } from "@/lib/mongodb";
import { createAdminAnnouncementNotification, type AdminAnnouncementNotification } from "@/lib/notifications";
import { sendAdminAnnouncementEmails } from "@/lib/email";

const pageSize = 25;

const announcementSchema = z.object({
  title: z.string().trim().min(1).max(120).regex(/^[^\r\n]+$/),
  message: z.string().trim().min(1).max(4000),
  audience: z.discriminatedUnion("audience", [
    z.object({ audience: z.literal("all") }),
    z.object({
      audience: z.literal("selected"),
      recipientIds: z.array(z.string().regex(/^[a-f\d]{24}$/i)).min(1),
    }),
  ]),
});

function getCustomerFilter() {
  const adminEmails = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);

  return {
    email: { $type: "string", $nin: adminEmails },
    role: { $ne: "admin" },
  };
}

export async function GET(request: Request) {
  const admin = await getAdminContextForPermission("customers.notify");
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const searchParams = new URL(request.url).searchParams;
  const page = Math.max(1, Math.min(100_000, Number(searchParams.get("page")) || 1));
  const search = (searchParams.get("search") || "").trim().slice(0, 100);
  const filter: Record<string, unknown> = getCustomerFilter();

  if (search) {
    const term = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ firstName: term }, { lastName: term }, { email: term }];
  }

  try {
    const db = await getDatabase();
    const users = db.collection("users");
    const [total, records] = await Promise.all([
      users.countDocuments(filter),
      users
        .find(filter, { projection: { firstName: 1, lastName: 1, email: 1 } })
        .sort({ firstName: 1, lastName: 1, _id: 1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .toArray(),
    ]);

    return NextResponse.json({
      recipients: records.map((user) => ({
        id: String(user._id),
        name: [user.firstName, user.lastName].filter((part) => typeof part === "string" && part).join(" ") || "Name not provided",
        email: String(user.email),
      })),
      page,
      pageSize,
      total,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
    });
  } catch (error) {
    console.error("Loading announcement recipients failed", error);
    return NextResponse.json({ error: "Could not load user accounts." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const admin = await getAdminContextForPermission("customers.notify");
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!isRequestFromSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin could not be verified." }, { status: 403 });
  }

  const parsed = announcementSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter an announcement title and message, then choose at least one recipient." },
      { status: 400 },
    );
  }

  try {
    const db = await getDatabase();
    const users = db.collection("users");
    const filter = getCustomerFilter();
    const recipientFilter = parsed.data.audience.audience === "all"
      ? filter
      : {
          ...filter,
          _id: {
            $in: [...new Set(parsed.data.audience.recipientIds)]
              .map((id) => new mongoose.Types.ObjectId(id)),
          },
        };
    const recipients = await users.find(
      recipientFilter,
      { projection: { firstName: 1, email: 1 } },
    ).toArray();
    const expectedCount = parsed.data.audience.audience === "all"
      ? recipients.length
      : new Set(parsed.data.audience.recipientIds).size;

    if (!recipients.length) {
      return NextResponse.json({ error: "No eligible user accounts were found for this announcement." }, { status: 404 });
    }
    if (recipients.length !== expectedCount) {
      return NextResponse.json(
        { error: "Some selected user accounts are no longer available. Refresh the recipient list and try again." },
        { status: 409 },
      );
    }

    const createdAt = new Date();
    const campaignId = randomUUID();
    const notifications = recipients.map((user) =>
      createAdminAnnouncementNotification({
        id: `announcement:${campaignId}:${String(user._id)}`,
        userEmail: String(user.email),
        title: parsed.data.title,
        message: parsed.data.message,
        createdAt,
      }),
    );

    await db.collection<AdminAnnouncementNotification>("notifications")
      .insertMany(notifications);

    let emailSentCount = 0;
    let emailFailedCount = recipients.length;
    let emailWarning: string | undefined;
    try {
      const emailResult = await sendAdminAnnouncementEmails({
        recipients: recipients.map((user) => ({
          email: String(user.email),
          firstName: typeof user.firstName === "string" ? user.firstName : "",
        })),
        title: parsed.data.title,
        message: parsed.data.message,
      });
      emailSentCount = emailResult.sentCount;
      emailFailedCount = emailResult.failedCount;
      if (emailFailedCount) {
        emailWarning = "Check Gmail delivery settings before retrying.";
      }
    } catch (error) {
      console.error("Starting announcement email delivery failed", error);
      emailWarning = "Dashboard notifications were created, but email delivery could not be started. Ask an administrator to check Gmail delivery.";
    }

    return NextResponse.json({
      dashboardCount: notifications.length,
      emailSentCount,
      emailFailedCount,
      emailWarning,
    }, { status: 201 });
  } catch (error) {
    console.error("Creating admin announcement failed", error);
    return NextResponse.json({ error: "Could not create the announcement." }, { status: 500 });
  }
}
