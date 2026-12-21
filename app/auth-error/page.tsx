import { Suspense } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import {
  googleSignInErrorDetails,
  type GoogleSignInErrorCode,
} from "@/lib/google-signin-errors";
import styles from "../not-found.module.css";

export const metadata: Metadata = {
  title: "Sign-in issue | Finorra",
  description: "We couldn't complete your Finorra sign-in.",
};

type AuthErrorPageProps = {
  searchParams: Promise<{ reason?: string; error?: string }>;
};

const authErrorDetails: Record<string, { title: string; message: string }> = {
  AccessDenied: {
    title: "Sign-in callback failed",
    message: "Auth.js reported AccessDenied. This can indicate a sign-in policy rejection or an error inside the callback; check the server logs for the underlying cause.",
  },
  CallbackRouteError: {
    title: "Google sign-in callback failed",
    message: "Finorra encountered an error while processing Google’s response. Check the server logs for the underlying error, then try again.",
  },
  Configuration: {
    title: "Sign-in configuration error",
    message: "Finorra could not complete authentication because of a server-side configuration or callback error. Check the server logs for details.",
  },
  OAuthAccountNotLinked: {
    title: "This Google account is already registered",
    message: "Sign in using the method previously associated with this email address. After signing in, contact support if you need help linking accounts.",
  },
  OAuthCallbackError: {
    title: "Google returned a sign-in error",
    message: "Google could not complete the authorization callback. Try again, and check the server logs if the problem continues.",
  },
  OAuthSignInError: {
    title: "Could not start Google sign-in",
    message: "Finorra could not start Google authorization. Check the Google sign-in configuration and try again.",
  },
};

export default function AuthErrorPage({ searchParams }: AuthErrorPageProps) {
  return (
    <Suspense fallback={<main className={styles.page}><p role="status">Loading sign-in details…</p></main>}>
      <AuthErrorDetails searchParams={searchParams} />
    </Suspense>
  );
}

async function AuthErrorDetails({ searchParams }: AuthErrorPageProps) {
  await connection();
  const { reason, error } = await searchParams;
  const detail = reason && Object.hasOwn(googleSignInErrorDetails, reason)
    ? googleSignInErrorDetails[reason as GoogleSignInErrorCode]
    : error && Object.hasOwn(authErrorDetails, error)
      ? authErrorDetails[error]
      : {
          title: error && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(error)
            ? `Sign-in failed (${error})`
            : "We couldn’t complete sign-in",
          message: error && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(error)
            ? "Finorra returned this authentication error code. Check the server logs for the underlying cause, then try again."
            : "Please try again. If the problem continues, contact Finorra support.",
        };

  return (
    <main className={styles.page}>
      <section aria-labelledby="auth-error-title" className={styles.card}>
        <Link aria-label="Finorra home" className={styles.brand} href="/home">
          <Image
            alt=""
            height={36}
            src="/finora_assets/brand/finora-mark.svg"
            width={36}
          />
          <span>FINORRA</span>
        </Link>
        <span className={styles.eyebrow}>SIGN-IN ISSUE</span>
        <div aria-hidden="true" className={styles.mark}>!</div>
        <h1 id="auth-error-title">{detail.title}</h1>
        <p>{detail.message}</p>
        <div className={styles.actions}>
          <Link className={styles.primaryAction} href="/login">Try signing in again</Link>
          <Link className={styles.secondaryAction} href="/open-account">Open an account</Link>
          <Link className={styles.homeLink} href="/home">Go to Finorra home</Link>
        </div>
      </section>
    </main>
  );
}
