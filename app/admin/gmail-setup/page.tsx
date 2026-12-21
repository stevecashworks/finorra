import { Suspense } from "react";
import GmailSetupForm from "@/components/gmail-setup-form";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getAdminContextForPermission } from "@/lib/admin-auth";
import styles from "../operations.module.css";

type GmailSetupPageProps = {
  searchParams: Promise<{ result?: string }>;
};

export const instant = false;

const resultMessages: Record<string, { message: string; success: boolean }> = {
  connected: { message: "Gmail is connected. The refresh token is encrypted and saved in the database.", success: true },
  cancelled: { message: "Google authentication was cancelled.", success: false },
  "invalid-session": { message: "The setup session expired or could not be verified. Start again.", success: false },
  configuration: { message: "Google OAuth configuration is incomplete. Check the server environment settings.", success: false },
  authorization: { message: "Google authorization failed. Check the OAuth client and redirect URI, then try again.", success: false },
  "refresh-token-missing": { message: "Google did not return a refresh token. Revoke the app's access in your Google account and try again.", success: false },
  scope: {
    message:
      "Google did not grant the Gmail send scope. In Google Cloud Console, enable the Gmail API and add https://www.googleapis.com/auth/gmail.send under Google Auth Platform > Data Access. If the OAuth app is in Testing, add this Gmail account as a test user. Then reconnect here and approve the requested permission.",
    success: false,
  },
  profile: { message: "Could not read the authenticated Gmail address. Confirm the account has Gmail enabled and try again.", success: false },
  storage: { message: "Gmail authentication succeeded, but saving the credentials failed. Check the server logs.", success: false },
};

export default async function GmailSetupPage({ searchParams }: GmailSetupPageProps) {
  await connection();
  if (!(await getAdminContextForPermission("settings.manage"))) redirect("/login");
  const canConfigure = Boolean(
    process.env.GMAIL_SETUP_SECRET &&
      process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET &&
      process.env.AUTH_SECRET &&
      process.env.AUTH_URL,
  );

  return (
    <div className={styles.page}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>OPERATIONS / EMAIL DELIVERY</p>
          <h1>Gmail delivery</h1>
          <p>Manage the account used for verification and welcome emails.</p>
        </div>
      </header>
      <section className={styles.setupCard}>
        <h2>Connect delivery account</h2>
        <p>
          Authenticate the Gmail account used for welcome and verification emails. Finorra requests
          permission to send mail and stores the refresh token encrypted in the database.
        </p>
        <Suspense fallback={null}>
          <SetupResult searchParams={searchParams} />
        </Suspense>
        {canConfigure ? (
          <GmailSetupForm />
        ) : (
          <p className={styles.error} role="alert">
            Server configuration is incomplete. Set GMAIL_SETUP_SECRET, AUTH_SECRET, AUTH_URL,
            GOOGLE_CLIENT_ID, and GOOGLE_CLIENT_SECRET before continuing.
          </p>
        )}
        <div className={styles.setupRedirect}>
          <span>Authorized redirect URI</span>
          <code>{new URL("/api/gmail/oauth/callback", process.env.AUTH_URL || "http://localhost:3000").toString()}</code>
        </div>
      </section>
    </div>
  );
}

async function SetupResult({ searchParams }: GmailSetupPageProps) {
  const { result } = await searchParams;
  const status = result ? resultMessages[result] : undefined;
  if (!status) return null;

  return (
    <p
      role={status.success ? "status" : "alert"}
      className={status.success ? styles.notice : styles.error}
    >
      {status.message}
    </p>
  );
}
