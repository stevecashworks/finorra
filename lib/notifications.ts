import type { LedgerJournal } from "./ledger";

export type CustomerNotification = {
  _id: string;
  userEmail: string;
  type: "transfer_sent" | "transfer_received" | "transaction_debit" | "transaction_credit";
  counterpartyName: string;
  accountLastFour?: string;
  amountMinor: number;
  reference: string;
  reason?: string;
  createdAt: Date;
  readAt: Date | null;
};

export type AdminAnnouncementNotification = {
  _id: string;
  userEmail: string;
  type: "admin_announcement";
  category: "announcement" | "account_status" | "support_reply";
  title: string;
  message: string;
  actionLabel?: string;
  actionUrl?: string;
  createdAt: Date;
  readAt: Date | null;
};

export type StoredCustomerNotification = CustomerNotification | AdminAnnouncementNotification;

export function createAdminAnnouncementNotification({
  id,
  userEmail,
  title,
  message,
  category = "announcement",
  actionLabel,
  actionUrl,
  createdAt,
}: {
  id: string;
  userEmail: string;
  title: string;
  message: string;
  category?: AdminAnnouncementNotification["category"];
  actionLabel?: string;
  actionUrl?: string;
  createdAt: Date;
}): AdminAnnouncementNotification {
  return {
    _id: id,
    userEmail,
    type: "admin_announcement",
    category,
    title,
    message,
    actionLabel,
    actionUrl,
    createdAt,
    readAt: null,
  };
}

export function createTransferNotifications({
  journal,
  senderEmail,
  senderName,
  senderAccountLastFour,
  recipientEmail,
  recipientName,
  recipientAccountLastFour,
}: {
  journal: Pick<LedgerJournal, "id" | "reference" | "amountMinor" | "reason" | "createdAt">;
  senderEmail: string;
  senderName: string;
  senderAccountLastFour: string;
  recipientEmail: string;
  recipientName: string;
  recipientAccountLastFour: string;
}): CustomerNotification[] {
  return [
    {
      _id: `transfer:${journal.id}:sent`,
      userEmail: senderEmail,
      type: "transfer_sent",
      counterpartyName: recipientName,
      accountLastFour: senderAccountLastFour,
      amountMinor: journal.amountMinor,
      reference: journal.reference,
      reason: journal.reason,
      createdAt: journal.createdAt,
      readAt: null,
    },
    {
      _id: `transfer:${journal.id}:received`,
      userEmail: recipientEmail,
      type: "transfer_received",
      counterpartyName: senderName,
      accountLastFour: recipientAccountLastFour,
      amountMinor: journal.amountMinor,
      reference: journal.reference,
      reason: journal.reason,
      createdAt: journal.createdAt,
      readAt: null,
    },
  ];
}

export function createCustomerDebitNotification({
  journal,
  userEmail,
  accountLastFour,
}: {
  journal: Pick<LedgerJournal, "id" | "reference" | "amountMinor" | "reason" | "description" | "createdAt">;
  userEmail: string;
  accountLastFour: string;
}): CustomerNotification {
  return createCustomerBalanceNotification({
    journal,
    userEmail,
    accountLastFour,
    direction: "debit",
  });
}

export function createCustomerBalanceNotification({
  journal,
  userEmail,
  accountLastFour,
  direction,
}: {
  journal: Pick<LedgerJournal, "id" | "reference" | "amountMinor" | "reason" | "description" | "createdAt">;
  userEmail: string;
  accountLastFour: string;
  direction: "credit" | "debit";
}): CustomerNotification {
  return {
    _id: `transaction:${journal.id}:${direction}`,
    userEmail,
    type: direction === "credit" ? "transaction_credit" : "transaction_debit",
    counterpartyName: "Finorra",
    accountLastFour,
    amountMinor: journal.amountMinor,
    reference: journal.reference,
    reason: journal.description || journal.reason,
    createdAt: journal.createdAt,
    readAt: null,
  };
}
