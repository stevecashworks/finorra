import { Suspense } from "react";
import type { ReactNode } from "react";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import SupportChatWidget from "@/components/support-chat-widget";

export const instant = false;

export default function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Suspense fallback={<p role="status">Checking your account…</p>}>
      <RequireCustomerSession>{children}</RequireCustomerSession>
    </Suspense>
  );
}

async function RequireCustomerSession({ children }: { children: ReactNode }) {
  await connection();
  const session = await auth();

  if (!session?.user?.email) {
    redirect("/login");
  }

  if (session.user.role === "admin") {
    redirect(
      session.user.authProvider === "credentials" ? "/admin" : "/login",
    );
  }

  if (session.user.customerStatus === "suspended") {
    redirect("/login?status=suspended");
  }

  return (
    <>
      {children}
      <SupportChatWidget />
    </>
  );
}
