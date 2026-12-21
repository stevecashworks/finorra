import bcrypt from "bcryptjs";

export const maximumTransactionPinAttempts = 4;
export const transactionPinLockoutMs = 60 * 60 * 1000;

const predictablePins = new Set([
  "0000", "1111", "2222", "3333", "4444", "5555", "6666", "7777", "8888", "9999",
  "0123", "1234", "2345", "3456", "4567", "5678", "6789",
  "9876", "8765", "7654", "6543", "5432", "4321", "3210",
]);

export function isPredictableTransactionPin(pin: string): boolean {
  return predictablePins.has(pin);
}

function lockedPinMessage() {
  return "Your transaction PIN is locked for one hour after four incorrect attempts. Reset it using the email link if you need access sooner.";
}

type TransactionPinState = {
  failedAttempts: number;
  lockedUntil?: Date;
};

type TransactionPinStore = {
  clearExpiredLockout: (now: Date) => Promise<void>;
  reserveAttempt: (now: Date) => Promise<boolean>;
  getState: () => Promise<TransactionPinState>;
  setLockout: (until: Date) => Promise<void>;
  resetAttempts: () => Promise<void>;
};

export class TransactionPinError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "TransactionPinError";
    this.status = status;
  }
}

export async function authorizeTransactionPin({
  pin,
  pinHash,
  lockedUntil,
  store,
}: {
  pin: string;
  pinHash: unknown;
  lockedUntil?: Date;
  store: TransactionPinStore;
}): Promise<void> {
  if (typeof pinHash !== "string") {
    throw new TransactionPinError("Set up your four-digit transaction PIN before making a transaction.", 409);
  }

  const now = new Date();
  if (lockedUntil instanceof Date && lockedUntil > now) {
    throw new TransactionPinError(lockedPinMessage(), 429);
  }
  if (lockedUntil instanceof Date && lockedUntil <= now) {
    await store.clearExpiredLockout(now);
  }

  if (!await store.reserveAttempt(now)) {
    const state = await store.getState();
    if (
      !(state.lockedUntil instanceof Date && state.lockedUntil > now) &&
      state.failedAttempts >= maximumTransactionPinAttempts
    ) {
      await store.setLockout(new Date(now.getTime() + transactionPinLockoutMs));
    }
    throw new TransactionPinError(lockedPinMessage(), 429);
  }

  const matches = await bcrypt.compare(pin, pinHash);
  if (!matches) {
    const state = await store.getState();
    if (state.failedAttempts >= maximumTransactionPinAttempts) {
      await store.setLockout(new Date(Date.now() + transactionPinLockoutMs));
      throw new TransactionPinError(lockedPinMessage(), 429);
    }
    const remaining = maximumTransactionPinAttempts - state.failedAttempts;
    throw new TransactionPinError(
      `That PIN is incorrect. ${remaining} ${remaining === 1 ? "attempt remains" : "attempts remain"} before transaction access is locked for one hour.`,
      401,
    );
  }

  await store.resetAttempts();
}
