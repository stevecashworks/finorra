import { randomInt } from "node:crypto";

export type UserRole = "customer" | "admin";

export function generateAccountNumber(): string {
  const prefix = randomInt(100_000, 1_000_000).toString();
  const suffix = randomInt(1_000, 10_000).toString();
  return `${prefix}${suffix}`;
}

export function getUserRole(email: string | null | undefined): UserRole {
  if (!email) return "customer";

  const adminEmails = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  return adminEmails.includes(email.toLowerCase()) ? "admin" : "customer";
}
