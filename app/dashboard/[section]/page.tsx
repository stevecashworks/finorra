import { notFound } from "next/navigation";
import DashboardSection from "@/components/dashboard-section";

export const instant = false;

const sections = [
  "accounts",
  "transfers",
  "bill-payments",
  "buy-data",
  "savings",
  "cards",
  "activity",
  "notifications",
  "support",
  "loans",
] as const;

export type DashboardSectionKey = (typeof sections)[number];

export default async function DashboardSectionPage({
  params,
}: PageProps<"/dashboard/[section]">) {
  const { section } = await params;
  if (!sections.includes(section as DashboardSectionKey)) notFound();
  return <DashboardSection section={section as DashboardSectionKey} />;
}