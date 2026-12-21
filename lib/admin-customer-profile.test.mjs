import assert from "node:assert/strict";
import test from "node:test";
import { customerProfileUpdateSchema } from "./admin-customer-profile.ts";
import { hasAdminPermission } from "./admin-permissions.ts";

test("accepts valid customer profile edits with an audit reason", () => {
  const result = customerProfileUpdateSchema.safeParse({
    fields: {
      firstName: "Avery",
      phone: "+12125550123",
      country: "US",
      dob: "1990-02-28",
    },
    reason: "Correcting details confirmed by the customer.",
  });

  assert.equal(result.success, true);
});

test("rejects invalid dates, phone numbers, and short audit reasons", () => {
  for (const input of [
    { fields: { dob: "1990-02-30" }, reason: "Verified by customer." },
    { fields: { dob: "2012-02-28" }, reason: "Verified by customer." },
    { fields: { phone: "not a phone" }, reason: "Verified by customer." },
    { fields: { firstName: "Avery" }, reason: "fix" },
  ]) {
    assert.equal(customerProfileUpdateSchema.safeParse(input).success, false);
  }
});

test("rejects changes to fields outside the editable customer profile", () => {
  const result = customerProfileUpdateSchema.safeParse({
    fields: { email: "new@example.test" },
    reason: "Customer requested an email change.",
  });

  assert.equal(result.success, false);
});

test("accepts identity edits only with valid last-four digits", () => {
  assert.equal(
    customerProfileUpdateSchema.safeParse({
      fields: { idType: "Passport", idNumber: "P1234567", ssnLast4: "1234" },
      reason: "Updating verified identity information.",
    }).success,
    true,
  );
  assert.equal(
    customerProfileUpdateSchema.safeParse({
      fields: { ssnLast4: "12345" },
      reason: "Updating verified identity information.",
    }).success,
    false,
  );
});

test("limits profile and identity editing permissions to designated roles", () => {
  assert.equal(hasAdminPermission("operations_admin", "customers.update"), true);
  assert.equal(hasAdminPermission("finance_officer", "customers.update"), false);
  assert.equal(hasAdminPermission("finance_officer", "customers.view"), true);
  assert.equal(hasAdminPermission("finance_officer", "customers.pii.view"), false);
  assert.equal(hasAdminPermission("compliance_officer", "customers.identity.manage"), true);
  assert.equal(hasAdminPermission("customer_support_officer", "customers.identity.manage"), false);
});
