import assert from "node:assert/strict";
import test from "node:test";
import bcrypt from "bcryptjs";
import {
  authorizeTransactionPin,
  TransactionPinError,
} from "./transaction-pin.ts";

const pinHash = await bcrypt.hash("2468", 4);

function createStore(failedAttempts = 0, lockedUntil) {
  const state = { failedAttempts, lockedUntil };
  return {
    state,
    store: {
      clearExpiredLockout: async () => {
        state.failedAttempts = 0;
        state.lockedUntil = undefined;
      },
      reserveAttempt: async (now) => {
        if (state.lockedUntil > now || state.failedAttempts >= 4) return false;
        state.failedAttempts += 1;
        return true;
      },
      getState: async () => ({ ...state }),
      setLockout: async (until) => {
        state.lockedUntil = until;
      },
      resetAttempts: async () => {
        state.failedAttempts = 0;
        state.lockedUntil = undefined;
      },
    },
  };
}

test("a correct transaction PIN clears failed attempts", async () => {
  const { state, store } = createStore(3);

  await authorizeTransactionPin({
    pin: "2468",
    pinHash,
    store,
  });

  assert.equal(state.failedAttempts, 0);
  assert.equal(state.lockedUntil, undefined);
});

test("four consecutive incorrect PIN attempts trigger a one-hour lockout", async () => {
  const { state, store } = createStore();

  for (let attempt = 1; attempt < 4; attempt += 1) {
    await assert.rejects(
      authorizeTransactionPin({ pin: "9999", pinHash, store }),
      (error) => error instanceof TransactionPinError && error.status === 401,
    );
    assert.equal(state.failedAttempts, attempt);
  }
  await assert.rejects(
    authorizeTransactionPin({ pin: "9999", pinHash, store }),
    (error) =>
      error instanceof TransactionPinError &&
      error.status === 429 &&
      error.message.includes("locked for one hour"),
  );

  const remainingLockoutMs = state.lockedUntil.getTime() - Date.now();
  assert.ok(remainingLockoutMs > 0 && remainingLockoutMs <= 60 * 60 * 1000);
  await assert.rejects(
    authorizeTransactionPin({ pin: "2468", pinHash, store }),
    (error) => error instanceof TransactionPinError && error.status === 429,
  );
});
