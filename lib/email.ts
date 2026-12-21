import { getGmailCredentials } from "@/lib/gmail-credentials";
import type { CustomerNotification } from "@/lib/notifications";

type WelcomeEmailOptions = {
  email: string;
  firstName: string;
  verificationUrl: string;
};

type PasswordResetEmailOptions = {
  email: string;
  firstName: string;
  resetUrl: string;
};

type TransactionPinResetEmailOptions = {
  email: string;
  firstName: string;
  resetUrl: string;
};

type AdminAnnouncementEmailOptions = {
  recipients: Array<{ email: string; firstName: string }>;
  title: string;
  message: string;
  actionLabel?: string;
  actionUrl?: string;
};

export class GmailOAuthTokenError extends Error {
  constructor(
    readonly code: string,
    status: number,
  ) {
    super(`Google OAuth token request failed (${status}; ${code}).`);
    this.name = "GmailOAuthTokenError";
  }
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

function encodeMimeSubject(value: string) {
  const chunks: string[] = [];
  let chunk = "";

  for (const character of value) {
    if (chunk && Buffer.byteLength(chunk + character, "utf8") > 45) {
      chunks.push(chunk);
      chunk = character;
    } else {
      chunk += character;
    }
  }
  if (chunk) chunks.push(chunk);

  return chunks
    .map((part) => `=?UTF-8?B?${Buffer.from(part, "utf8").toString("base64")}?=`)
    .join("\r\n ");
}

async function getGmailSender() {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
  const gmailCredentials = await getGmailCredentials();

  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !gmailCredentials) {
    throw new Error("Gmail API credentials are not fully configured.");
  }

  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      client_secret: GOOGLE_CLIENT_SECRET,
      refresh_token: gmailCredentials.refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });

  if (!tokenResponse.ok) {
    const tokenError: { error?: unknown } | null = await tokenResponse.json().catch(() => null);
    const code = typeof tokenError?.error === "string" ? tokenError.error : "unknown_error";
    throw new GmailOAuthTokenError(code, tokenResponse.status);
  }

  const tokenData: { access_token?: string } = await tokenResponse.json();
  if (!tokenData.access_token) {
    throw new Error("Google OAuth response did not include an access token.");
  }

  return {
    accessToken: tokenData.access_token,
    senderEmail: gmailCredentials.senderEmail,
  };
}

export async function sendWelcomeVerificationEmail({
  email,
  firstName,
  verificationUrl,
}: WelcomeEmailOptions) {
  const { accessToken, senderEmail } = await getGmailSender();

  const safeFirstName = escapeHtml(firstName || "there");
  const safeVerificationUrl = escapeHtml(verificationUrl);
  const boundary = `finorra-${crypto.randomUUID()}`;
  const text = [
    `Hi ${firstName || "there"},`,
    "",
    "Welcome to Finorra. Expect a clear view of your finances, straightforward everyday banking, and thoughtful tools designed to help you stay in control.",
    "",
    `Verify your email address: ${verificationUrl}`,
    "",
    "For your security, your account will be deleted if you do not verify your email within 7 days.",
    "",
    "We’re glad you’re here,",
    "The Finorra team",
  ].join("\r\n");
  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;background:#f2f5f3;font-family:Arial,Helvetica,sans-serif;color:#19352e">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:36px 12px;background:#f2f5f3">
      <tr><td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e0e9e4;border-radius:16px;overflow:hidden">
          <tr><td style="padding:28px 40px;background:#123b32;color:#ffffff">
            <div style="font-size:13px;font-weight:700;letter-spacing:3px">FINORRA</div>
            <div style="margin-top:8px;font-size:12px;color:#b9d8ca">BANKING, MADE CLEAR</div>
          </td></tr>
          <tr><td style="padding:40px">
            <div style="font-size:13px;font-weight:700;letter-spacing:1px;color:#47816d">WELCOME ABOARD</div>
            <h1 style="margin:12px 0 16px;font-size:30px;line-height:1.2;color:#19352e">A better banking experience starts here.</h1>
            <p style="font-size:16px;line-height:1.65">Hi ${safeFirstName},</p>
            <p style="font-size:15px;line-height:1.7;color:#52675f">Welcome to Finorra. Expect a clear view of your finances, straightforward everyday banking, and thoughtful tools designed to help you stay in control.</p>
            <p style="margin:28px 0;text-align:center">
              <a href="${safeVerificationUrl}" style="display:inline-block;padding:15px 26px;border-radius:7px;background:#18735c;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700">Verify your email</a>
            </p>
            <p style="font-size:13px;line-height:1.7;color:#64776f">For your security, your account will be deleted if you do not verify your email within <strong>7 days</strong>.</p>
            <p style="font-size:13px;line-height:1.7;color:#64776f">If the button doesn’t work, copy and paste this link into your browser:<br><a href="${safeVerificationUrl}" style="color:#18735c;word-break:break-all">${safeVerificationUrl}</a></p>
            <p style="margin-top:28px;font-size:14px;line-height:1.7;color:#52675f">We’re glad you’re here,<br><strong>The Finorra team</strong></p>
          </td></tr>
          <tr><td style="padding:18px 40px;background:#f7faf8;color:#819088;font-size:11px;line-height:1.6">This email was sent because an account was created with this address. If that wasn’t you, you can ignore this message.</td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
  const rawMessage = [
    `From: Finorra <${senderEmail}>`,
    `To: ${email}`,
    "Subject: Welcome to Finorra - verify your email",
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    text,
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    html,
    `--${boundary}--`,
  ].join("\r\n");

  const sendResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ raw: Buffer.from(rawMessage).toString("base64url") }),
    cache: "no-store",
  });

  if (!sendResponse.ok) {
    throw new Error(`Gmail API send request failed (${sendResponse.status}).`);
  }
}

export async function sendWelcomeEmail({
  email,
  firstName,
}: {
  email: string;
  firstName: string;
}) {
  const { accessToken, senderEmail } = await getGmailSender();
  const safeFirstName = escapeHtml(firstName || "there");
  const boundary = `finorra-${crypto.randomUUID()}`;
  const text = [
    `Hi ${firstName || "there"},`,
    "",
    "Welcome to Finorra. Your account is ready, and we’re glad you’re here.",
    "You can sign in to explore your dashboard, manage your accounts, and get help from our support team whenever you need it.",
    "",
    "The Finorra team",
  ].join("\r\n");
  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;background:#f2f5f3;font-family:Arial,Helvetica,sans-serif;color:#19352e">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:36px 12px;background:#f2f5f3">
      <tr><td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e0e9e4;border-radius:16px;overflow:hidden">
          <tr><td style="padding:28px 40px;background:#123b32;color:#ffffff"><strong>FINORRA</strong></td></tr>
          <tr><td style="padding:40px">
            <div style="font-size:13px;font-weight:700;letter-spacing:1px;color:#47816d">WELCOME ABOARD</div>
            <h1 style="margin:12px 0 16px;font-size:30px;line-height:1.2;color:#19352e">We’re glad you’re here.</h1>
            <p style="font-size:16px;line-height:1.65">Hi ${safeFirstName},</p>
            <p style="font-size:15px;line-height:1.7;color:#52675f">Your Finorra account is ready. Sign in to explore your dashboard, manage your accounts, and get help from our support team whenever you need it.</p>
            <p style="margin-top:28px;font-size:14px;line-height:1.7;color:#52675f">The Finorra team</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
  const rawMessage = [
    `From: Finorra <${senderEmail}>`,
    `To: ${email}`,
    `Subject: ${encodeMimeSubject("Welcome to Finorra")}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    text,
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    html,
    `--${boundary}--`,
  ].join("\r\n");

  const sendResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ raw: Buffer.from(rawMessage).toString("base64url") }),
    cache: "no-store",
  });
  if (!sendResponse.ok) {
    throw new Error(`Gmail API welcome email send failed (${sendResponse.status}).`);
  }
}

export async function sendPasswordResetEmail({
  email,
  firstName,
  resetUrl,
}: PasswordResetEmailOptions) {
  const { accessToken, senderEmail } = await getGmailSender();
  const safeFirstName = escapeHtml(firstName || "there");
  const safeResetUrl = escapeHtml(resetUrl);
  const boundary = `finorra-${crypto.randomUUID()}`;
  const text = [
    `Hi ${firstName || "there"},`,
    "",
    "We received a request to reset the password for your Finorra account.",
    "",
    `Reset your password: ${resetUrl}`,
    "",
    "This link expires in 15 minutes and can only be used once. If you did not request a password reset, you can ignore this email.",
    "",
    "The Finorra team",
  ].join("\r\n");
  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;background:#f2f5f3;font-family:Arial,Helvetica,sans-serif;color:#19352e">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:36px 12px;background:#f2f5f3">
      <tr><td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e0e9e4;border-radius:16px;overflow:hidden">
          <tr><td style="padding:28px 40px;background:#123b32;color:#ffffff">
            <div style="font-size:13px;font-weight:700;letter-spacing:3px">FINORRA</div>
          </td></tr>
          <tr><td style="padding:40px">
            <h1 style="margin:0 0 16px;font-size:28px;line-height:1.2;color:#19352e">Reset your password</h1>
            <p style="font-size:16px;line-height:1.65">Hi ${safeFirstName},</p>
            <p style="font-size:15px;line-height:1.7;color:#52675f">We received a request to reset the password for your Finorra account.</p>
            <p style="margin:28px 0;text-align:center">
              <a href="${safeResetUrl}" style="display:inline-block;padding:15px 26px;border-radius:7px;background:#18735c;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700">Reset password</a>
            </p>
            <p style="font-size:13px;line-height:1.7;color:#64776f">This link expires in <strong>15 minutes</strong> and can only be used once. If you did not request a password reset, you can ignore this email.</p>
            <p style="font-size:13px;line-height:1.7;color:#64776f">If the button doesn’t work, copy and paste this link into your browser:<br><a href="${safeResetUrl}" style="color:#18735c;word-break:break-all">${safeResetUrl}</a></p>
            <p style="margin-top:28px;font-size:14px;line-height:1.7;color:#52675f">The Finorra team</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
  const rawMessage = [
    `From: Finorra <${senderEmail}>`,
    `To: ${email}`,
    "Subject: Reset your Finorra password",
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    text,
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    html,
    `--${boundary}--`,
  ].join("\r\n");

  const sendResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ raw: Buffer.from(rawMessage).toString("base64url") }),
    cache: "no-store",
  });

  if (!sendResponse.ok) {
    throw new Error(`Gmail API send request failed (${sendResponse.status}).`);
  }
}

export async function sendTransactionPinResetEmail({
  email,
  firstName,
  resetUrl,
}: TransactionPinResetEmailOptions) {
  const { accessToken, senderEmail } = await getGmailSender();
  const safeFirstName = escapeHtml(firstName || "there");
  const safeResetUrl = escapeHtml(resetUrl);
  const boundary = `finorra-${crypto.randomUUID()}`;
  const text = [
    `Hi ${firstName || "there"},`,
    "",
    "We received a request to reset the transaction PIN for your Finorra account.",
    "",
    `Reset your transaction PIN: ${resetUrl}`,
    "",
    "This link expires in 15 minutes and can only be used once. If you did not request this change, you can ignore this email.",
    "",
    "The Finorra team",
  ].join("\r\n");
  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;background:#f2f5f3;font-family:Arial,Helvetica,sans-serif;color:#19352e">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:36px 12px;background:#f2f5f3">
      <tr><td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e0e9e4;border-radius:16px;overflow:hidden">
          <tr><td style="padding:28px 40px;background:#123b32;color:#ffffff"><strong>FINORRA</strong></td></tr>
          <tr><td style="padding:40px">
            <h1 style="margin:0 0 16px;font-size:28px;color:#19352e">Reset your transaction PIN</h1>
            <p style="font-size:16px;line-height:1.65">Hi ${safeFirstName},</p>
            <p style="font-size:15px;line-height:1.7;color:#52675f">Use this secure link to choose a new four-digit transaction PIN.</p>
            <p style="margin:28px 0;text-align:center">
              <a href="${safeResetUrl}" style="display:inline-block;padding:15px 26px;border-radius:7px;background:#18735c;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700">Reset transaction PIN</a>
            </p>
            <p style="font-size:13px;line-height:1.7;color:#64776f">This link expires in <strong>15 minutes</strong> and can only be used once. If you did not request this change, you can ignore this email.</p>
            <p style="font-size:13px;line-height:1.7;color:#64776f">If the button doesn’t work, copy and paste this link into your browser:<br><a href="${safeResetUrl}" style="color:#18735c;word-break:break-all">${safeResetUrl}</a></p>
            <p style="margin-top:28px;font-size:14px;line-height:1.7;color:#52675f">The Finorra team</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
  const rawMessage = [
    `From: Finorra <${senderEmail}>`,
    `To: ${email}`,
    "Subject: Reset your Finorra transaction PIN",
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    text,
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    html,
    `--${boundary}--`,
  ].join("\r\n");
  const sendResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ raw: Buffer.from(rawMessage).toString("base64url") }),
    cache: "no-store",
  });
  if (!sendResponse.ok) {
    throw new Error(`Gmail API send request failed (${sendResponse.status}).`);
  }
}

export async function sendAdminAnnouncementEmails({
  recipients,
  title,
  message,
  actionLabel,
  actionUrl,
}: AdminAnnouncementEmailOptions) {
  const { accessToken, senderEmail } = await getGmailSender();
  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message).replace(/\r\n|\r|\n/g, "<br>");
  const safeActionLabel = actionLabel ? escapeHtml(actionLabel) : "";
  const safeActionUrl = actionUrl ? escapeHtml(actionUrl) : "";
  let sentCount = 0;
  let failedCount = 0;

  const sendToRecipient = async (recipient: AdminAnnouncementEmailOptions["recipients"][number]) => {
    const firstName = recipient.firstName || "there";
    const safeFirstName = escapeHtml(firstName);
    const boundary = `finorra-${crypto.randomUUID()}`;
    const text = [
      `Hi ${firstName},`,
      "",
      title,
      "",
      message,
      ...(actionUrl ? ["", `${actionLabel || "Open Finorra"}: ${actionUrl}`] : []),
      "",
      "You can also view this message in your Finorra dashboard.",
      "",
      "The Finorra team",
    ].join("\r\n");
    const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;background:#f2f5f3;font-family:Arial,Helvetica,sans-serif;color:#19352e">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:36px 12px;background:#f2f5f3">
      <tr><td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e0e9e4;border-radius:16px;overflow:hidden">
          <tr><td style="padding:28px 40px;background:#123b32;color:#ffffff"><strong>FINORRA</strong></td></tr>
          <tr><td style="padding:40px">
            <h1 style="margin:0 0 16px;font-size:26px;line-height:1.3;color:#19352e">${safeTitle}</h1>
            <p style="font-size:16px;line-height:1.65">Hi ${safeFirstName},</p>
            <p style="font-size:15px;line-height:1.7;color:#52675f">${safeMessage}</p>
            ${actionUrl ? `<p style="margin:28px 0;text-align:center"><a href="${safeActionUrl}" style="display:inline-block;padding:15px 26px;border-radius:7px;background:#18735c;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700">${safeActionLabel || "Open Finorra"}</a></p>` : ""}
            <p style="font-size:13px;line-height:1.7;color:#64776f">You can also view this message in your Finorra dashboard.</p>
            <p style="margin-top:28px;font-size:14px;line-height:1.7;color:#52675f">The Finorra team</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
    const encodedSubject = encodeMimeSubject(`Finorra: ${title}`);
    const rawMessage = [
      `From: Finorra <${senderEmail}>`,
      `To: ${recipient.email}`,
      `Subject: ${encodedSubject}`,
      "MIME-Version: 1.0",
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      "",
      `--${boundary}`,
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: 8bit",
      "",
      text,
      `--${boundary}`,
      "Content-Type: text/html; charset=UTF-8",
      "Content-Transfer-Encoding: 8bit",
      "",
      html,
      `--${boundary}--`,
    ].join("\r\n");

    const sendResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw: Buffer.from(rawMessage).toString("base64url") }),
      cache: "no-store",
    });

    if (!sendResponse.ok) {
      throw new Error(`Gmail API announcement send failed (${sendResponse.status}).`);
    }
  };

  const concurrency = 5;
  for (let offset = 0; offset < recipients.length; offset += concurrency) {
    const results = await Promise.all(recipients.slice(offset, offset + concurrency).map(async (recipient) => {
      try {
        await sendToRecipient(recipient);
        return true;
      } catch (error) {
        console.error("Sending admin announcement email failed", error);
        return false;
      }
    }));
    sentCount += results.filter(Boolean).length;
    failedCount += results.length - results.filter(Boolean).length;
  }

  return { sentCount, failedCount };
}

export async function sendCustomerTransactionEmail(notification: CustomerNotification) {
  const { accessToken, senderEmail } = await getGmailSender();
  const isCredit = notification.type === "transfer_received" || notification.type === "transaction_credit";
  const action = isCredit ? "credited" : "debited";
  const amount = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(notification.amountMinor / 100);
  const account = notification.accountLastFour
    ? `account ending ${notification.accountLastFour}`
    : "your account";
  const reason = notification.reason || "Internal Finorra customer transfer";
  const safeReason = escapeHtml(reason);
  const title = isCredit ? "Credit alert" : "Debit alert";
  const counterpartyLabel = notification.type === "transfer_sent"
    ? "Recipient"
    : notification.type === "transfer_received"
      ? "Sender"
      : "Transaction";
  const counterparty = notification.type === "transaction_debit" || notification.type === "transaction_credit"
    ? reason
    : notification.counterpartyName;
  const safeCounterparty = escapeHtml(counterparty);
  const date = notification.createdAt.toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
  const text = [
    title,
    "",
    `Your ${account} was ${action} ${amount} for ${reason}.`,
    `${counterpartyLabel}: ${counterparty}`,
    `Date: ${date} UTC`,
    `Reference: ${notification.reference}`,
    "",
    "The Finorra team",
  ].join("\r\n");
  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;background:#f2f5f3;font-family:Arial,Helvetica,sans-serif;color:#19352e">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:36px 12px;background:#f2f5f3">
      <tr><td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e0e9e4;border-radius:16px;overflow:hidden">
          <tr><td style="padding:28px 40px;background:#123b32;color:#ffffff"><strong>FINORRA</strong></td></tr>
          <tr><td style="padding:40px">
            <h1 style="margin:0 0 16px;font-size:28px;color:#19352e">${title}</h1>
            <p style="font-size:16px;line-height:1.7">Your ${escapeHtml(account)} was <strong>${action} ${escapeHtml(amount)}</strong> for ${safeReason}.</p>
            <p style="font-size:14px;line-height:1.7;color:#52675f">${counterpartyLabel}: ${safeCounterparty}<br>Date: ${escapeHtml(date)} UTC<br>Reference: ${escapeHtml(notification.reference)}</p>
            <p style="font-size:14px;color:#52675f">The Finorra team</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
  const boundary = `finorra-${crypto.randomUUID()}`;
  const rawMessage = [
    `From: Finorra <${senderEmail}>`,
    `To: ${notification.userEmail}`,
    `Subject: Finorra ${title.toLowerCase()}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    text,
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    html,
    `--${boundary}--`,
  ].join("\r\n");

  const sendResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ raw: Buffer.from(rawMessage).toString("base64url") }),
    cache: "no-store",
  });

  if (!sendResponse.ok) {
    throw new Error(`Gmail API send request failed (${sendResponse.status}).`);
  }
}
