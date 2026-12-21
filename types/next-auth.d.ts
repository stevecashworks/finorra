import "next-auth";
import type { UserRole } from "@/lib/account";
import type { AdminRole } from "@/lib/admin-permissions";
import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface User {
    role?: UserRole;
    adminRole?: AdminRole;
    adminStatus?: "active" | "disabled";
    accountNumber?: string | null;
    customerStatus?: "active" | "suspended";
  }

  interface Session {
    user: DefaultSession["user"] & {
      role: UserRole;
      adminRole?: AdminRole;
      adminStatus?: "active" | "disabled";
      accountNumber: string | null;
      authProvider?: "credentials" | "google";
      customerStatus: "active" | "suspended";
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    role?: import("@/lib/account").UserRole;
    adminRole?: AdminRole;
    adminStatus?: "active" | "disabled";
    accountNumber?: string | null;
    authProvider?: "credentials" | "google";
    customerStatus?: "active" | "suspended";
  }
}
