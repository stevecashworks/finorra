import { auth } from "@/auth";
import { getUserRole } from "@/lib/account";

export async function getActiveCustomerEmail():
  Promise<{ email: string } | { error: string; status: number }> {
  const session = await auth();
  if (!session?.user?.email) return { error: "Unauthorized", status: 401 };
  const email = session.user.email.trim().toLowerCase();
  if (session.user.role !== "customer" || getUserRole(email) !== "customer") {
    return { error: "Forbidden", status: 403 };
  }
  if (session.user.customerStatus === "suspended") {
    return { error: "This account is suspended.", status: 403 };
  }
  return { email };
}
