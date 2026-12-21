import { Suspense } from "react";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import AdminShell from "@/components/admin-shell";
import { getAdminContext } from "@/lib/admin-auth";

export const instant = false;

export default function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Suspense fallback={<p role="status">Checking your account…</p>}>
      <RequireAdminSession>{children}</RequireAdminSession>
    </Suspense>
  );
}

async function RequireAdminSession({ children }: { children: ReactNode }) {
  await connection();
  const admin = await getAdminContext();
  if (!admin) redirect("/login");

  return (
    <AdminShell
      email={admin.email}
      role={admin.role}
    >
      {children}
    </AdminShell>
  );
}
