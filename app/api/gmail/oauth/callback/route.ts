import { NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  getGoogleOAuthRedirectUri,
  gmailSetupCookieName,
  gmailStateCookieName,
  isValidOAuthState,
  isValidSetupSession,
} from "@/lib/gmail-oauth";
import { saveGmailCredentials } from "@/lib/gmail-credentials";

const gmailSendScope = "https://www.googleapis.com/auth/gmail.send";

function getCookieValue(header: string, name: string) {
  const cookie = header
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return cookie?.slice(name.length + 1);
}

function setupResult(request: Request, result: string) {
  const url = new URL("/admin/gmail-setup", request.url);
  url.searchParams.set("result", result);
  const response = NextResponse.redirect(url);
  const secure = new URL(request.url).protocol === "https:";
  for (const name of [gmailSetupCookieName, gmailStateCookieName]) {
    response.cookies.set(name, "", {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/api/gmail/oauth",
      maxAge: 0,
    });
  }
  return response;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const cookies = request.headers.get("cookie") || "";
  const session = await auth();

  if (
    !session?.user?.email ||
    session.user.role !== "admin" ||
    session.user.authProvider !== "credentials" ||
    !isValidSetupSession(getCookieValue(cookies, gmailSetupCookieName)) ||
    !isValidOAuthState(
      url.searchParams.get("state"),
      getCookieValue(cookies, gmailStateCookieName),
    )
  ) {
    return setupResult(request, "invalid-session");
  }

  if (url.searchParams.has("error")) {
    return setupResult(request, "cancelled");
  }

  const code = url.searchParams.get("code");
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
  if (!code || !GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    return setupResult(request, "configuration");
  }

  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: getGoogleOAuthRedirectUri(),
        grant_type: "authorization_code",
      }),
      cache: "no-store",
    });

    if (!tokenResponse.ok) {
      console.error("Gmail OAuth token exchange failed", tokenResponse.status);
      return setupResult(request, "authorization");
    }

    const tokenData: {
      access_token?: string;
      refresh_token?: string;
      scope?: string;
    } = await tokenResponse.json();
    if (!tokenData.access_token || !tokenData.refresh_token) {
      return setupResult(request, "refresh-token-missing");
    }

    const grantedScopes = new Set((tokenData.scope || "").split(" "));
    if (!grantedScopes.has(gmailSendScope)) {
      return setupResult(request, "scope");
    }

    const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
      cache: "no-store",
    });
    if (!profileResponse.ok) {
      console.error("Gmail profile lookup failed", profileResponse.status);
      return setupResult(request, "profile");
    }

    const profile: { email?: string } = await profileResponse.json();
    if (!profile.email || !/^[^\s@<>]+@[^\s@<>]+$/.test(profile.email)) {
      return setupResult(request, "profile");
    }

    await saveGmailCredentials(tokenData.refresh_token, profile.email);
    return setupResult(request, "connected");
  } catch (error) {
    console.error("Gmail OAuth setup failed", error);
    return setupResult(request, "storage");
  }
}
