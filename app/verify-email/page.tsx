import { createHash } from "node:crypto";
import { Suspense } from "react";
import { connection } from "next/server";
import { getDatabase } from "@/lib/mongodb";

type VerifyEmailPageProps = {
  searchParams: Promise<{ token?: string | string[] }>;
};

export default function VerifyEmailPage({ searchParams }: VerifyEmailPageProps) {
  return (
    <VerificationPageShell>
      <Suspense fallback={<VerificationState pending />}>
        <VerifyEmailResult searchParams={searchParams} />
      </Suspense>
    </VerificationPageShell>
  );
}

async function VerifyEmailResult({ searchParams }: VerifyEmailPageProps) {
  await connection();
  const { token } = await searchParams;
  let verified = false;

  if (typeof token === "string" && /^[a-f\d]{64}$/i.test(token)) {
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const db = await getDatabase();
    const now = new Date();
    const result = await db.collection("users").updateOne(
      {
        emailVerificationTokenHash: tokenHash,
        emailVerificationExpiresAt: { $gt: now },
      },
      {
        $set: {
          emailVerifiedAt: now,
          emailVerificationMethod: "link",
          updatedAt: now,
        },
        $unset: { emailVerificationTokenHash: "", emailVerificationExpiresAt: "" },
      },
    );
    verified = result.modifiedCount === 1;
  }

  return <VerificationState verified={verified} />;
}

function VerificationPageShell({ children }: { children: React.ReactNode }) {
  return (
    <main
      style={{
        minHeight: "100svh",
        display: "grid",
        placeItems: "center",
        padding: 24,
        background: "#eef3f1",
        color: "#19352e",
        fontFamily: "Arial, Helvetica, sans-serif",
      }}
    >
      {children}
    </main>
  );
}

function VerificationState({
  verified = false,
  pending = false,
}: {
  verified?: boolean;
  pending?: boolean;
}) {
  return (
    <section
      style={{
        width: "min(520px, 100%)",
        padding: "48px 36px",
        border: "1px solid #dbe5e1",
        borderRadius: 16,
        background: "#fff",
        boxShadow: "0 24px 70px rgba(29, 63, 73, .12)",
        textAlign: "center",
      }}
    >
      <p style={{ margin: "0 0 12px", color: "#18735c", fontSize: 13, fontWeight: 700, letterSpacing: 3 }}>
        FINORRA
      </p>
      <h1 style={{ margin: "0 0 16px", fontSize: 30 }}>
        {pending
          ? "Verifying your email..."
          : verified
            ? "Your email is verified"
            : "This verification link is invalid or expired"}
      </h1>
      <p style={{ color: "#64776f", fontSize: 15, lineHeight: 1.7 }}>
        {pending
          ? "Please wait while we confirm your email address."
          : verified
            ? "Thanks for confirming your email. Your Finorra account is ready for you."
            : "Verification links can only be used once and expire after 7 days. If your account has expired, please register again."}
      </p>
      <a
        href="/home"
        style={{
          display: "inline-block",
          marginTop: 16,
          padding: "13px 22px",
          borderRadius: 7,
          background: "#18735c",
          color: "#fff",
          fontSize: 14,
          fontWeight: 700,
          textDecoration: "none",
        }}
      >
        Continue to Finorra
      </a>
    </section>
  );
}
