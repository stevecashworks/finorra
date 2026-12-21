import { auth } from "@/auth";
import { getUserRole } from "@/lib/account";
import { getDatabase } from "@/lib/mongodb";
import {
  hasAdminPermission,
  isAdminRole,
  type AdminPermission,
  type AdminRole,
} from "@/lib/admin-permissions";

export type AdminContext = {
  email: string;
  role: AdminRole;
};

function getConfiguredAdminEmails() {
  return (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
}

export async function getAdminContext(): Promise<AdminContext | null> {
  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase();

  if (
    !session?.user?.email ||
    !email ||
    session?.user?.role !== "admin" ||
    session?.user?.authProvider !== "credentials" ||
    session.user.adminStatus === "disabled"
  ) {
    return null;
  }

  if (getConfiguredAdminEmails().includes(email) && getUserRole(email) === "admin") {
    return { email, role: "super_admin" };
  }

  if (!isAdminRole(session.user.adminRole)) return null;

  const user = await (await getDatabase()).collection("users").findOne(
    { email },
    { projection: { adminRole: 1, adminStatus: 1 } },
  );
  if (
    !user ||
    user.adminRole !== session.user.adminRole ||
    user.adminStatus !== "active"
  ) {
    return null;
  }

  return { email, role: session.user.adminRole };
}

export async function getAdminContextForPermission(
  permission: AdminPermission,
): Promise<AdminContext | null> {
  const context = await getAdminContext();
  return context && hasAdminPermission(context.role, permission)
    ? context
    : null;
}

export async function getAdminIdentity() {
  return (await getAdminContext())?.email ?? null;
}

export function maskAdminEmail(email: string): string {
  const [localPart, domain] = email.split("@");
  if (!localPart || !domain) return "Hidden";
  return `${localPart.charAt(0)}***@${domain}`;
}

export function maskAdminPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits ? `•••• ${digits.slice(-2)}` : "Hidden";
}

export function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
