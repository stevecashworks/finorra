import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import AdminAccountDetail from "@/components/admin-account-detail";
import { getAdminContextForPermission } from "@/lib/admin-auth";
import styles from "../../operations.module.css";

export default function AdminAccountDetailPage({
  params,
}: {
  params: Promise<{ accountId: string }>;
}) {
  return (
    <Suspense fallback={<p role="status">Loading account details…</p>}>
      <AdminAccountDetailContent params={params} />
    </Suspense>
  );
}

async function AdminAccountDetailContent({
  params,
}: {
  params: Promise<{ accountId: string }>;
}) {
  await connection();
  if (!(await getAdminContextForPermission("accounts.view"))) notFound();
  const { accountId } = await params;

  return (
    <div className={styles.page}>
      <AdminAccountDetail accountId={accountId} key={accountId} />
    </div>
  );
}
