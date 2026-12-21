import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getAdminContextForPermission } from "@/lib/admin-auth";
import AdminLedgerDirectory from "@/components/admin-ledger-directory";
import styles from "../operations.module.css";

export default async function AdminLedgerPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string }>;
}) {
  await connection();
  if (!(await getAdminContextForPermission("ledger.view"))) notFound();
  const { search = "" } = await searchParams;

  return (
    <div className={styles.page}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>FINANCIAL OPERATIONS / LEDGER</p>
          <h1>Ledger journals</h1>
          <p>Immutable posted records and their balanced entries.</p>
        </div>
        <span className={styles.asOf}>Internal records only · USD</span>
      </header>
      <p className={styles.dataNotice}>
        This ledger does not represent external bank settlement. Existing stored balances remain
        unchanged until the controlled migration is explicitly reviewed and applied.
      </p>
      <AdminLedgerDirectory initialSearch={search} />
    </div>
  );
}
