import mongoose from "mongoose";

// Cached Mongoose connection for Next.js serverless (Vercel).
// Requires MONGODB_URI in server env (never NEXT_PUBLIC_, never in GitHub).
declare global { var __talaashMongoose: Promise<typeof mongoose> | undefined; }

export async function connectDb() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not configured on the server.");
  if (!global.__talaashMongoose) {
    global.__talaashMongoose = mongoose.connect(uri, { dbName: process.env.MONGODB_DB || "talaash" });
  }
  return global.__talaashMongoose;
}
