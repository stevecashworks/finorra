import assert from "node:assert/strict";
import test from "node:test";
import {
  createAdminAnnouncementNotification,
  createCustomerBalanceNotification,
  createCustomerDebitNotification,
  createTransferNotifications,
} from "./notifications.ts";

test("an admin announcement creates an unread dashboard notification", () => {
  const createdAt = new Date("2026-01-04T03:04:05.000Z");
  const notification = createAdminAnnouncementNotification({
    id: "announcement-1",
    userEmail: "customer@example.test",
    title: "Service update",
    message: "We will be performing maintenance tonight.",
    createdAt,
  });

  assert.equal(notification._id, "announcement-1");
  assert.equal(notification.userEmail, "customer@example.test");
  assert.equal(notification.type, "admin_announcement");
  assert.equal(notification.category, "announcement");
  assert.equal(notification.title, "Service update");
  assert.equal(notification.message, "We will be performing maintenance tonight.");
  assert.equal(notification.createdAt, createdAt);
  assert.equal(notification.readAt, null);
});

test("an account status notification includes a support action", () => {
  const notification = createAdminAnnouncementNotification({
    id: "account-status-1",
    userEmail: "customer@example.test",
    title: "Your account has been disabled",
    message: "Transactions are blocked until the account is re-enabled.",
    category: "account_status",
    actionLabel: "Contact chat support",
    actionUrl: "/dashboard/support",
    createdAt: new Date("2026-01-04T03:04:05.000Z"),
  });

  assert.equal(notification.category, "account_status");
  assert.equal(notification.actionLabel, "Contact chat support");
  assert.equal(notification.actionUrl, "/dashboard/support");
  assert.equal(notification.readAt, null);
});

test("a transfer creates distinct sent and received notifications for both customers", () => {
  const journal = {
    id: "journal-1",
    reference: "TRF-123",
    amountMinor: 7250,
    reason: "Family support",
    createdAt: new Date("2026-01-02T03:04:05.000Z"),
  };

  const [sent, received] = createTransferNotifications({
    journal,
    senderEmail: "sender@example.test",
    senderName: "Sender Person",
    senderAccountLastFour: "1234",
    recipientEmail: "recipient@example.test",
    recipientName: "Recipient Person",
    recipientAccountLastFour: "5678",
  });

  test("a customer credit creates an unread credited-balance notification", () => {
    const notification = createCustomerBalanceNotification({
      journal: {
        id: "journal-credit",
        reference: "LED-123",
        amountMinor: 2400,
        reason: "Account correction",
        description: "Account correction",
        createdAt: new Date("2026-01-03T03:04:05.000Z"),
      },
      userEmail: "customer@example.test",
      accountLastFour: "9753",
      direction: "credit",
    });

    assert.equal(notification.type, "transaction_credit");
    assert.equal(notification.amountMinor, 2400);
    assert.equal(notification.reason, "Account correction");
    assert.equal(notification.readAt, null);
  });

  test("a customer debit creates a notification with account suffix and reason", () => {
    const notification = createCustomerDebitNotification({
      journal: {
        id: "journal-debit",
        reference: "TXN-123",
        amountMinor: 1200,
        reason: "Electricity bill payment",
        description: "Electricity bill payment · account ending 2468",
        createdAt: new Date("2026-01-02T03:04:05.000Z"),
      },
      userEmail: "customer@example.test",
      accountLastFour: "9753",
    });

    assert.equal(notification.type, "transaction_debit");
    assert.equal(notification.accountLastFour, "9753");
    assert.equal(notification.amountMinor, 1200);
    assert.equal(notification.reason, "Electricity bill payment · account ending 2468");
    assert.equal(notification.userEmail, "customer@example.test");
  });

  assert.equal(sent.userEmail, "sender@example.test");
  assert.equal(sent.type, "transfer_sent");
  assert.equal(sent.counterpartyName, "Recipient Person");
  assert.equal(sent.accountLastFour, "1234");
  assert.equal(received.userEmail, "recipient@example.test");
  assert.equal(received.type, "transfer_received");
  assert.equal(received.counterpartyName, "Sender Person");
  assert.equal(received.accountLastFour, "5678");
  assert.equal(sent.amountMinor, received.amountMinor);
  assert.equal(sent.reference, received.reference);
  assert.equal(sent.reason, "Family support");
  assert.equal(sent.readAt, null);
  assert.equal(received.readAt, null);
  assert.notEqual(sent._id, received._id);
  assert.equal(sent._id, `transfer:${journal.id}:sent`);
  assert.equal(received._id, `transfer:${journal.id}:received`);
});
