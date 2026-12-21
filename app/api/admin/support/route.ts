import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminContextForPermission } from "@/lib/admin-auth";
import { sendAdminAnnouncementEmails } from "@/lib/email";
import { isRequestFromSameOrigin } from "@/lib/gmail-oauth";
import { getDatabase } from "@/lib/mongodb";
import { createAdminAnnouncementNotification } from "@/lib/notifications";
import type { AdminAnnouncementNotification } from "@/lib/notifications";
import {
  defaultSupportSettings,
  normalizeSupportSettings,
  type SupportConversation,
  type SupportMessage,
  type SupportSettingsRecord,
} from "@/lib/support-chat";

const pageSize = 20;
const replySchema = z.object({
  conversationId: z.string().min(1).max(320),
  message: z.string().trim().min(1).max(4000),
});
const updateSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("mark-read"), conversationId: z.string().min(1).max(320) }),
  z.object({
    action: z.literal("settings"),
    supportEnabled: z.boolean(),
    emailNotificationsEnabled: z.boolean(),
  }),
]);

export async function GET(request: Request) {
  const admin = await getAdminContextForPermission("customers.support");
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const db = await getDatabase();
    const conversations = db.collection<SupportConversation>("support_conversations");
    const settingsRecord = await db.collection<SupportSettingsRecord>("app_settings").findOne({ _id: "support" });
    const settings = normalizeSupportSettings(settingsRecord || defaultSupportSettings);
    const params = new URL(request.url).searchParams;
    const conversationId = params.get("conversationId");

    if (params.get("summary") === "1") {
      const unreadRecords = await conversations.find(
        { unreadAdminCount: { $gt: 0 } },
        { projection: { unreadAdminCount: 1 } },
      ).toArray();
      return NextResponse.json({
        unreadCount: unreadRecords.reduce(
          (total, conversation) => total + (conversation.unreadAdminCount || 0),
          0,
        ),
      });
    }

    if (conversationId) {
      const conversation = await conversations.findOne({ _id: conversationId });
      if (!conversation) {
        return NextResponse.json({ error: "Support conversation not found." }, { status: 404 });
      }
      return NextResponse.json({ conversation, settings });
    }

    const page = Math.max(1, Math.min(100_000, Number(params.get("page")) || 1));
    const [total, records] = await Promise.all([
      conversations.countDocuments({}),
      conversations
        .find(
          {},
          {
            projection: {
              ownerEmail: 1,
              ownerName: 1,
              status: 1,
              unreadAdminCount: 1,
              unreadCustomerCount: 1,
              createdAt: 1,
              updatedAt: 1,
              messages: { $slice: -1 },
            },
          },
        )
        .sort({ updatedAt: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .toArray(),
    ]);
    return NextResponse.json({
      conversations: records.map((conversation) => ({
        id: conversation._id,
        ownerEmail: conversation.ownerEmail,
        ownerName: conversation.ownerName,
        status: conversation.status,
        unreadAdminCount: conversation.unreadAdminCount || 0,
        updatedAt: conversation.updatedAt,
        lastMessage: conversation.messages?.[0] || null,
      })),
      settings,
      page,
      pageSize,
      total,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
    });
  } catch (error) {
    console.error("Loading admin support inbox failed", error);
    return NextResponse.json({ error: "Could not load the support inbox." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const admin = await getAdminContextForPermission("customers.support");
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!isRequestFromSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin could not be verified." }, { status: 403 });
  }

  const parsed = replySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a reply of up to 4,000 characters." }, { status: 400 });
  }

  try {
    const db = await getDatabase();
    const conversations = db.collection<SupportConversation>("support_conversations");
    const conversation = await conversations.findOne({ _id: parsed.data.conversationId });
    if (!conversation) {
      return NextResponse.json({ error: "Support conversation not found." }, { status: 404 });
    }
    const now = new Date();
    const message: SupportMessage = {
      id: randomUUID(),
      sender: "admin",
      senderEmail: admin.email,
      message: parsed.data.message,
      createdAt: now,
    };
    await conversations.updateOne(
      { _id: conversation._id },
      {
        $push: { messages: { $each: [message], $slice: -500 } },
        $inc: { unreadCustomerCount: 1 },
        $set: { updatedAt: now },
      },
    );

    let dashboardWarning: string | undefined;
    try {
      await db.collection<AdminAnnouncementNotification>("notifications").insertOne(
        createAdminAnnouncementNotification({
          id: `support-reply:${message.id}`,
          userEmail: conversation.ownerEmail,
          title: "Support replied to your message",
          message: parsed.data.message,
          category: "support_reply",
          actionLabel: "Open support chat",
          actionUrl: "/dashboard/support",
          createdAt: now,
        }),
      );
    } catch (error) {
      console.error("Support replied but creating the customer notification failed", error);
      dashboardWarning = "The reply was saved, but its dashboard notification could not be created.";
    }

    let emailWarning: string | undefined;
    try {
      const emailResult = await sendAdminAnnouncementEmails({
        recipients: [{ email: conversation.ownerEmail, firstName: conversation.ownerName }],
        title: "A Finorra support agent replied",
        message: parsed.data.message,
        actionLabel: "Open support chat",
        actionUrl: new URL("/dashboard/support", process.env.AUTH_URL || new URL(request.url).origin).toString(),
      });
      if (emailResult.failedCount) {
        emailWarning = "The reply was saved, but the email alert could not be delivered.";
      }
    } catch (error) {
      console.error("Sending customer support reply email failed", error);
      emailWarning = "The reply was saved, but the email alert could not be sent.";
    }

    return NextResponse.json({ message, dashboardWarning, emailWarning }, { status: 201 });
  } catch (error) {
    console.error("Sending admin support reply failed", error);
    return NextResponse.json({ error: "Could not send the support reply." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const admin = await getAdminContextForPermission("customers.support");
  if (!admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!isRequestFromSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin could not be verified." }, { status: 403 });
  }

  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Choose a valid support inbox update." }, { status: 400 });
  }

  try {
    const db = await getDatabase();
    if (parsed.data.action === "mark-read") {
      const update = await db.collection<SupportConversation>("support_conversations").updateOne(
        { _id: parsed.data.conversationId },
        { $set: { unreadAdminCount: 0 } },
      );
      if (!update.matchedCount) {
        return NextResponse.json({ error: "Support conversation not found." }, { status: 404 });
      }
      return NextResponse.json({ success: true });
    }

    const settings = {
      supportEnabled: parsed.data.supportEnabled,
      emailNotificationsEnabled: parsed.data.emailNotificationsEnabled,
      updatedAt: new Date(),
      updatedBy: admin.email,
    };
    await db.collection<SupportSettingsRecord>("app_settings").updateOne(
      { _id: "support" },
      { $set: settings },
      { upsert: true },
    );
    return NextResponse.json({ settings });
  } catch (error) {
    console.error("Updating admin support settings failed", error);
    return NextResponse.json({ error: "Could not update support settings." }, { status: 500 });
  }
}
