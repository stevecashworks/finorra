export const googleSignInErrorDetails = {
  "google-email-missing": {
    title: "Google didn’t provide an email",
    message: "Google did not return an email address for this account. Check that email access is enabled for your Google account, then try again.",
  },
  "google-email-unverified": {
    title: "Verify your Google email first",
    message: "Google did not confirm that this email address is verified. Verify it in your Google Account, then try signing in again.",
  },
  "staff-google-disabled": {
    title: "Use staff sign-in",
    message: "This email is assigned to a Finorra staff account. Staff accounts must sign in with their staff credentials; Google sign-in is disabled for them.",
  },
  "customer-account-suspended": {
    title: "This account is suspended",
    message: "This Finorra customer account is suspended and cannot sign in. Contact Finorra support if you believe this is a mistake.",
  },
} as const;

export type GoogleSignInErrorCode = keyof typeof googleSignInErrorDetails;

export function getGoogleSignInErrorRedirect(code: GoogleSignInErrorCode): string {
  return `/auth-error?reason=${encodeURIComponent(code)}`;
}
