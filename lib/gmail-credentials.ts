import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { getDatabase } from "@/lib/mongodb";

type StoredGmailCredentials = {
  _id: "gmail";
  encryptedRefreshToken: string;
  iv: string;
  authTag: string;
  senderEmail: string;
  connectedAt: Date;
};

function getEncryptionKey() {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error("AUTH_SECRET must be configured to encrypt Gmail credentials.");
  }
  return createHash("sha256").update(secret).digest();
}

export async function saveGmailCredentials(refreshToken: string, senderEmail: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const encryptedRefreshToken = Buffer.concat([
    cipher.update(refreshToken, "utf8"),
    cipher.final(),
  ]);
  const db = await getDatabase();

  await db.collection<StoredGmailCredentials>("app_settings").updateOne(
    { _id: "gmail" },
    {
      $set: {
        encryptedRefreshToken: encryptedRefreshToken.toString("base64"),
        iv: iv.toString("base64"),
        authTag: cipher.getAuthTag().toString("base64"),
        senderEmail,
        connectedAt: new Date(),
      },
    },
    { upsert: true },
  );
}

export async function getGmailCredentials() {
  const db = await getDatabase();
  const credentials = await db
    .collection<StoredGmailCredentials>("app_settings")
    .findOne({ _id: "gmail" });

  if (!credentials) return null;

  const decipher = createDecipheriv(
    "aes-256-gcm",
    getEncryptionKey(),
    Buffer.from(credentials.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(credentials.authTag, "base64"));
  const refreshToken = Buffer.concat([
    decipher.update(Buffer.from(credentials.encryptedRefreshToken, "base64")),
    decipher.final(),
  ]).toString("utf8");

  return { refreshToken, senderEmail: credentials.senderEmail };
}
