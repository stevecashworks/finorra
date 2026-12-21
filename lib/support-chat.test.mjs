import assert from "node:assert/strict";
import test from "node:test";
import {
  defaultSupportSettings,
  getSupportConversationId,
  normalizeSupportSettings,
} from "./support-chat.ts";

test("support chat defaults to enabled with admin email alerts on", () => {
  assert.deepEqual(normalizeSupportSettings(null), defaultSupportSettings);
});

test("support chat settings preserve explicit disabled values", () => {
  assert.deepEqual(
    normalizeSupportSettings({
      supportEnabled: false,
      emailNotificationsEnabled: false,
    }),
    {
      supportEnabled: false,
      emailNotificationsEnabled: false,
    },
  );
});

test("support conversations use a normalized customer email key", () => {
  assert.equal(getSupportConversationId(" Customer@Example.Test "), "support:customer@example.test");
});
