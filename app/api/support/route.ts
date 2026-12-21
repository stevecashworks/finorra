import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isRequestFromSameOrigin } from "@/lib/gmail-oauth";
import { sendAdminAnnouncementEmails } from "@/lib/email";
import { getActiveCustomerEmail } from "@/lib/customer-access";
import { getDatabase } from "@/lib/mongodb";
import {
  defaultSupportSettings,
  getSupportConversationId,
  normalizeSupportSettings,
  type SupportConversation,
  type SupportMessage,
  type SupportSettingsRecord,
} from "@/lib/support-chat";
import type { AdminAnnouncementNotification } from "@/lib/notifications";

const messageSchema = z.object({
  message: z.string().trim().min(1).max(4000),
});

const readSchema = z.object({ action: z.literal("mark-read") });

async function getAdminRecipients(db: Awaited<ReturnType<typeof getDatabase>>) {
  const configuredRecipients = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)
    .map((email) => ({ email, firstName: "Admin" }));
  const supportAdmins = await db.collection("users").find(
    {
      adminRole: { $in: ["super_admin", "operations_admin", "customer_support_officer"] },
      adminStatus: "active",
      email: { $type: "string" },
    },
    { projection: { email: 1, firstName: 1 } },
  ).toArray();
  const recipients = [
    ...configuredRecipients,
    ...supportAdmins.map((user) => ({
      email: String(user.email).trim().toLowerCase(),
      firstName: typeof user.firstName === "string" ? user.firstName : "Admin",
    })),
  ];
  return [...new Map(recipients.map((recipient) => [recipient.email, recipient])).values()];
}

export async function GET() {
  const customer = await getActiveCustomerEmail();
  if ("error" in customer) {
    return NextResponse.json({ error: customer.error }, { status: customer.status });
  }

  try {
    const db = await getDatabase();
    const settingRecord = await db.collection<SupportSettingsRecord>("app_settings").findOne({ _id: "support" });
    const settings = normalizeSupportSettings(settingRecord);
    const conversation = await db.collection<SupportConversation>("support_conversations")
      .findOne({ _id: getSupportConversationId(customer.email) });
    return NextResponse.json({
      enabled: settings.supportEnabled,
      conversation: conversation
        ? {
            messages: conversation.messages || [],
            unreadCustomerCount: conversation.unreadCustomerCount || 0,
          }
        : { messages: [], unreadCustomerCount: 0 },
    });
  } catch (error) {
    console.error("Loading customer support chat failed", error);
    return NextResponse.json({ error: "Could not load support chat." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const customer = await getActiveCustomerEmail();
  if ("error" in customer) {
    return NextResponse.json({ error: customer.error }, { status: customer.status });
  }
  if (!isRequestFromSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin could not be verified." }, { status: 403 });
  }

  const parsed = messageSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a message of up to 4,000 characters." }, { status: 400 });
  }

  try {
    const db = await getDatabase();
    const settingRecord = await db.collection<SupportSettingsRecord>("app_settings").findOne({ _id: "support" });
    const settings = normalizeSupportSettings(settingRecord || defaultSupportSettings);
    if (!settings.supportEnabled) {
      return NextResponse.json(
        { error: "Support chat is temporarily unavailable. Please try again later." },
        { status: 503 },
      );
    }

    const user = await db.collection("users").findOne(
      { email: customer.email },
      { projection: { firstName: 1, lastName: 1 } },
    );
    const ownerName = [user?.firstName, user?.lastName]
      .filter((name): name is string => typeof name === "string" && Boolean(name.trim()))
      .join(" ") || customer.email;
    const now = new Date();
    const conversationId = getSupportConversationId(customer.email);
    const message: SupportMessage = {
      id: randomUUID(),
      sender: "customer",
      senderEmail: customer.email,
      message: parsed.data.message,
      createdAt: now,
    };
    const conversations = db.collection<SupportConversation>("support_conversations");

    await conversations.updateOne(
      { _id: conversationId },
      {
        $setOnInsert: {
          ownerEmail: customer.email,
          ownerName,
          status: "open",
          messages: [],
          unreadAdminCount: 0,
          unreadCustomerCount: 0,
          createdAt: now,
        },
      },
      { upsert: true },
    );
    await conversations.updateOne(
      { _id: conversationId },
      {
        $push: { messages: { $each: [message], $slice: -500 } },
        $inc: { unreadAdminCount: 1 },
        $set: { ownerName, updatedAt: now },
      },
    );

    let emailWarning: string | undefined;
    if (settings.emailNotificationsEnabled) {
      try {
        const recipients = await getAdminRecipients(db);
        if (!recipients.length) {
          emailWarning = "Your message is saved, but no support email recipients are configured.";
        } else {
          const emailResult = await sendAdminAnnouncementEmails({
            recipients,
            title: "New customer support message",
            message: `${ownerName} (${customer.email}) wrote:\n\n${parsed.data.message}`,
            actionLabel: "Open support inbox",
            actionUrl: new URL("/admin/support", process.env.AUTH_URL || new URL(request.url).origin).toString(),
          });
          if (emailResult.failedCount) {
            emailWarning = "Your message is saved, but an email alert could not be delivered to every admin.";
          }
        }
      } catch (error) {
        console.error("Sending new support message alerts failed", error);
        emailWarning = "Your message is saved, but an email alert could not be sent.";
      }
    }

    return NextResponse.json({ message, emailWarning }, { status: 201 });
  } catch (error) {
    console.error("Sending customer support message failed", error);
    return NextResponse.json({ error: "Could not send your message." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const customer = await getActiveCustomerEmail();
  if ("error" in customer) {
    return NextResponse.json({ error: customer.error }, { status: customer.status });
  }
  if (!isRequestFromSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin could not be verified." }, { status: 403 });
  }

  const parsed = readSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Choose a valid support chat action." }, { status: 400 });
  }

  try {
    const db = await getDatabase();
    await Promise.all([
      db.collection<SupportConversation>("support_conversations").updateOne(
        { _id: getSupportConversationId(customer.email) },
        { $set: { unreadCustomerCount: 0 } },
      ),
      db.collection<AdminAnnouncementNotification>("notifications").updateMany(
        {
          userEmail: customer.email,
          type: "admin_announcement",
          category: "support_reply",
          readAt: null,
        },
        { $set: { readAt: new Date() } },
      ),
    ]);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Marking customer support replies read failed", error);
    return NextResponse.json({ error: "Could not update support chat." }, { status: 500 });
  }
}
