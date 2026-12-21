import NextAuth from "next-auth";
import type { JWT } from "next-auth/jwt";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import bcrypt from "bcryptjs";
import { createHash, timingSafeEqual } from "node:crypto";
import { getDatabase } from "@/lib/mongodb";
import { generateAccountNumber, getUserRole } from "@/lib/account";
import { isAdminRole } from "@/lib/admin-permissions";
import { getGoogleSignInErrorRedirect } from "@/lib/google-signin-errors";
import { sendWelcomeEmail } from "@/lib/email";

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt" },
  pages: { error: "/auth-error" },
  providers: [
    Credentials({
      name: "Email",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      authorize: async (credentials) => {
        if (!credentials?.email || !credentials?.password) return null;

        const email = String(credentials.email).trim().toLowerCase();
        const password = String(credentials.password);
        const testAdminPassword = process.env.ADMIN_TEST_PASSWORD;
        if (
          process.env.NODE_ENV === "development" &&
          testAdminPassword &&
          getUserRole(email) === "admin" &&
          timingSafeEqual(
            createHash("sha256").update(password).digest(),
            createHash("sha256").update(testAdminPassword).digest(),
          )
        ) {
          return {
            id: `test-admin:${email}`,
            name: "Test Admin",
            email,
            role: "admin",
            adminRole: "super_admin",
            adminStatus: "active",
            accountNumber: null,
          };
        }

        const db = await getDatabase();
        const user = await db.collection("users").findOne({
          email,
        });

        if (
          !user?.passwordHash ||
          user.customerStatus === "suspended" ||
          (isAdminRole(user.adminRole) && user.adminStatus !== "active")
        ) return null;
        const valid = await bcrypt.compare(password, user.passwordHash);
        if (!valid || !user.emailVerifiedAt) return null;

        const adminRole = isAdminRole(user.adminRole) ? user.adminRole : undefined;
        return {
          id: String(user._id),
          name: [user.firstName, user.lastName].filter(Boolean).join(" ") || null,
          email: String(user.email),
          role: adminRole || getUserRole(String(user.email)) === "admin" ? "admin" : "customer",
          ...(adminRole ? { adminRole, adminStatus: "active" } : {}),
          accountNumber: user.accountNumber || null,
          customerStatus: user.customerStatus === "suspended" ? "suspended" : "active",
        };
      },
    }),
    ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? [Google({
          clientId: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        })]
      : []),
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider === "google") {
        if (!user.email) return getGoogleSignInErrorRedirect("google-email-missing");
        const email = user.email.trim().toLowerCase();
        if (getUserRole(email) === "admin") {
          return getGoogleSignInErrorRedirect("staff-google-disabled");
        }

        const db = await getDatabase();
        const isEmailVerified = profile?.email_verified === true;
        if (!isEmailVerified) {
          return getGoogleSignInErrorRedirect("google-email-unverified");
        }

        const users = db.collection("users");
        const existingUser = await users.findOne(
          { email },
          {
            projection: {
              applicationStatus: 1,
              accountNumber: 1,
              role: 1,
              customerStatus: 1,
              emailVerifiedAt: 1,
              emailVerificationMethod: 1,
              adminRole: 1,
              googleWelcomeEmailPending: 1,
            },
          },
        );
        if (isAdminRole(existingUser?.adminRole)) {
          return getGoogleSignInErrorRedirect("staff-google-disabled");
        }
        if (existingUser?.customerStatus === "suspended") {
          return getGoogleSignInErrorRedirect("customer-account-suspended");
        }
        const now = new Date();
        const wasVerifiedByLink =
          existingUser?.emailVerifiedAt instanceof Date &&
          existingUser.emailVerificationMethod === "link";

        await users.updateOne(
          { email },
          {
            $set: {
              email,
              firstName: profile?.given_name || "",
              lastName: profile?.family_name || "",
              role: getUserRole(email),
              accountNumber: existingUser?.accountNumber || generateAccountNumber(),
              googleSubject: account.providerAccountId,
              emailVerifiedAt: wasVerifiedByLink ? existingUser.emailVerifiedAt : now,
              emailVerificationMethod: wasVerifiedByLink ? "link" : "google",
              updatedAt: now,
            },
            $unset: {
              emailVerificationTokenHash: "",
              emailVerificationExpiresAt: "",
              welcomeEmailSentAt: "",
            },
            $setOnInsert: {
              createdAt: new Date(),
              balance: 0,
              budgetItems: [],
              savingsGoals: [],
              googleWelcomeEmailPending: true,
            },
          },
          { upsert: true },
        );
        if (!existingUser || existingUser.googleWelcomeEmailPending === true) {
          try {
            await sendWelcomeEmail({
              email,
              firstName: typeof profile?.given_name === "string" ? profile.given_name : "",
            });
            await users.updateOne(
              { email, googleWelcomeEmailPending: true },
              {
                $set: { googleWelcomeEmailSentAt: new Date() },
                $unset: { googleWelcomeEmailPending: "" },
              },
            );
          } catch (error) {
            console.error("Sending Google sign-in welcome email failed", error);
          }
        }
      }
      return true;
    },
    async jwt({ token, account }) {
      if (account?.provider) {
        token.authProvider = account.provider === "credentials" ? "credentials" : "google";
      }

      if (!token.email) return token;

      const db = await getDatabase();
      const user = await db.collection("users").findOne(
        { email: token.email.toLowerCase() },
        {
          projection: {
            role: 1,
            accountNumber: 1,
            firstName: 1,
            lastName: 1,
            customerStatus: 1,
            adminRole: 1,
            adminStatus: 1,
          },
        },
      );

      const role = getUserRole(token.email);
      const adminRole = isAdminRole(user?.adminRole) ? user.adminRole : undefined;
      const accountNumber = user?.accountNumber || generateAccountNumber();
      if (user && (!user.accountNumber || user.role !== role)) {
        await db.collection("users").updateOne(
          { _id: user._id },
          { $set: { accountNumber, role, updatedAt: new Date() } },
        );
      }

      const typedToken = token as JWT & {
        role: "customer" | "admin";
        adminRole?: import("@/lib/admin-permissions").AdminRole;
        adminStatus?: "active" | "disabled";
        accountNumber: string | null;
        customerStatus: "active" | "suspended";
      };
      typedToken.role = adminRole || role === "admin" ? "admin" : "customer";
      typedToken.adminRole = adminRole || (role === "admin" ? "super_admin" : undefined);
      typedToken.adminStatus = adminRole
        ? user?.adminStatus === "active" ? "active" : "disabled"
        : role === "admin" ? "active" : undefined;
      typedToken.accountNumber = accountNumber;
      typedToken.customerStatus =
        user?.customerStatus === "suspended" ? "suspended" : "active";
      return typedToken;
    },
    async session({ session, token }) {
      const typedToken = token as JWT & {
        role?: "customer" | "admin";
        adminRole?: import("@/lib/admin-permissions").AdminRole;
        adminStatus?: "active" | "disabled";
        accountNumber?: string | null;
        customerStatus?: "active" | "suspended";
      };
      if (session.user) {
        session.user.role = typedToken.role || "customer";
        session.user.adminRole = typedToken.adminRole;
        session.user.adminStatus = typedToken.adminStatus;
        session.user.accountNumber = typedToken.accountNumber || null;
        session.user.authProvider = typedToken.authProvider;
        session.user.customerStatus = typedToken.customerStatus || "active";
      }
      return session;
    },
  },
});
