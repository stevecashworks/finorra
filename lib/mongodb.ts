import mongoose from "mongoose"

const globalWithMongoose = globalThis as typeof globalThis & {
  mongoosePromise?: Promise<typeof mongoose>;
};

export async function getDatabase() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is not set. Add it to .env.local.");
  }

  const connection =
    globalWithMongoose.mongoosePromise ??
    mongoose.connect(uri, { dbName: process.env.MONGODB_DB || "finorra" });
  globalWithMongoose.mongoosePromise = connection;

  try {
    const connectedMongoose = await connection;
    const db = connectedMongoose.connection.db;
    if (!db) {
      throw new Error("Mongoose connected without an active database.");
    }
    return db;
  } catch (error) {
    if (globalWithMongoose.mongoosePromise === connection) {
      delete globalWithMongoose.mongoosePromise;
    }
    throw error;
  }
}