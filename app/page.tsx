
import { Suspense, type ReactNode } from "react";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { connection } from "next/server";

export default function IndexPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center">
          <p role="status">Checking your account…</p>
        </main>
      }
    >
      <RouteAuthenticatedUser />
    </Suspense>
  );
}

async function RouteAuthenticatedUser(): Promise<ReactNode> {
  await connection();
  const session = await auth();

  if (!session?.user?.email) {
    redirect("/home");
  }

  if (session.user.role === "admin") {
    redirect(
      session.user.authProvider === "credentials" ? "/admin" : "/login",
    );
  }

  redirect("/dashboard");
  return null;
}
