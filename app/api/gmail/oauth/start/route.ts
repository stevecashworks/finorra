import { NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  createOAuthState,
  createSetupSession,
  getGoogleOAuthRedirectUri,
  gmailOAuthLifetimeSeconds,
  gmailSetupCookieName,
  gmailStateCookieName,
  isRequestFromSameOrigin,
} from "@/lib/gmail-oauth";

export async function POST(request: Request) {
  const session = await auth();
  if (
    !session?.user?.email ||
    session.user.role !== "admin" ||
    session.user.authProvider !== "credentials"
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isRequestFromSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin could not be verified." }, { status: 403 });
  }

  if (!process.env.GMAIL_SETUP_SECRET) {
    return NextResponse.json({ error: "GMAIL_SETUP_SECRET must be configured." }, { status: 503 });
  }

  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    return NextResponse.json({ error: "Google OAuth credentials are not configured." }, { status: 503 });
  }

  let redirectUri: string;
  try {
    redirectUri = getGoogleOAuthRedirectUri();
  } catch {
    return NextResponse.json({ error: "AUTH_URL must be configured before connecting Gmail." }, { status: 503 });
  }

  const state = createOAuthState();
  const authorizationUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorizationUrl.search = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    access_type: "offline",
    prompt: "consent",
    scope: [
      "openid",
      "email",
      "https://www.googleapis.com/auth/gmail.send",
    ].join(" "),
    state,
  }).toString();

  const response = NextResponse.redirect(authorizationUrl, 303);
  const secure = new URL(request.url).protocol === "https:";
  response.cookies.set(gmailSetupCookieName, createSetupSession(), {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/api/gmail/oauth",
    maxAge: gmailOAuthLifetimeSeconds,
  });
  response.cookies.set(gmailStateCookieName, state, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/api/gmail/oauth",
    maxAge: gmailOAuthLifetimeSeconds,
  });
  return response;
}
