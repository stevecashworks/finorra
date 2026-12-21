import AdminCustomerProfile from "@/components/admin-customer-profile";
import mongoose from "mongoose";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getAdminContextForPermission } from "@/lib/admin-auth";
import { getDatabase } from "@/lib/mongodb";
import styles from "../../operations.module.css";

export default async function AdminCustomerProfilePage({
  params,
}: {
  params: Promise<{ customerId: string }>;
}) {
  await connection();
  if (!(await getAdminContextForPermission("customers.view"))) notFound();
  const { customerId } = await params;
  if (!mongoose.Types.ObjectId.isValid(customerId)) notFound();

  const adminEmails = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  const customer = await (await getDatabase()).collection("users").findOne(
    {
      _id: new mongoose.Types.ObjectId(customerId),
      email: { $nin: adminEmails },
      adminRole: { $exists: false },
    },
    { projection: { _id: 1 } },
  );
  if (!customer) notFound();

  return (
    <div className={styles.page}>
      <AdminCustomerProfile customerId={customerId} key={customerId} />
    </div>
  );
}
