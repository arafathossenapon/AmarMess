import { randomBytes } from "node:crypto";
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { MongoClient } from "mongodb";
import mongoose from "mongoose";
import type { Mess } from "./domain";
import { validCode } from "./invite";

const globalDb = globalThis as typeof globalThis & {
  messAuth?: ReturnType<typeof makeAuth>;
  messAuthClient?: MongoClient;
  messConnection?: ReturnType<typeof mongoose.connect>;
};
const database = () => process.env.MONGODB_DB || "amarmess";
export const legacyMessId = "mess";
function uri() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required");
  return process.env.MONGODB_URI;
}
function makeAuth(client: MongoClient) {
  if (!process.env.BETTER_AUTH_SECRET || !process.env.BETTER_AUTH_URL) throw new Error("Better Auth configuration is required");
  return betterAuth({
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: process.env.BETTER_AUTH_URL,
    database: mongodbAdapter(client.db(database()), { client, transaction: false }),
    emailAndPassword: { enabled: true, minPasswordLength: 10, revokeSessionsOnPasswordReset: true },
    user: { additionalFields: { workspaceRegistration: { type: "boolean", required: false, input: false } } },

    databaseHooks: {
      user: { create: { before: async (user, context) => {
        const record = await readMess(legacyMessId);
        const email = user.email.toLowerCase();
        const legacyMember = record?.data.people.find(person => person.email === email);
        if (legacyMember && !validCode(context?.headers?.get("x-mess-invite"), legacyMember.invite)) return false;
        return { data: { ...user, email, workspaceRegistration: !legacyMember } };
      } } },
    },
  });
}
export async function auth() {
  const client = globalDb.messAuthClient ??= new MongoClient(uri(), {
    serverSelectionTimeoutMS: 8000,
    maxPoolSize: 8,
  });
  // Wait for a usable topology before the adapter starts making database calls.
  // MongoClient connects again when its cached topology has closed.
  await client.connect();
  return globalDb.messAuth ??= makeAuth(client);
}
export async function issueMemberReset(email: string, joinedAfter?: string) {
  const { internalAdapter } = await (await auth()).$context;
  const account = await internalAdapter.findUserByEmail(email, { includeAccounts: true });
  if (!account?.accounts.some(item => item.providerId === "credential") ||
      (joinedAfter && account.user.createdAt.toISOString() < joinedAfter)) return null;
  const code = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
  await internalAdapter.createVerificationValue({
    identifier: "reset-password:" + code,
    value: account.user.id,
    expiresAt,
  });
  return { resetCode: code, expiresAt: expiresAt.getTime() };
}
const schema = new mongoose.Schema({
  _id: String,
  revision: { type: Number, required: true },
  data: { type: mongoose.Schema.Types.Mixed, required: true },
}, { versionKey: false });
schema.index({ "data.people.accountId": 1 });
schema.index({ "data.people.invite": 1 });
const Model = mongoose.models.MessLedger || mongoose.model("MessLedger", schema);
async function connect() {
  if (!globalDb.messConnection) {
    globalDb.messConnection = mongoose.connect(uri(), { dbName: database(), serverSelectionTimeoutMS: 5000, maxPoolSize: 8 })
      .catch(error => { globalDb.messConnection = undefined; throw error; });
  }
  await globalDb.messConnection;
}
type MessRecord = { _id: string; revision: number; data: Mess };
export async function readMess(id: string) {
  await connect();
  return Model.findById(id).lean<MessRecord>().exec();
}
export async function listAccountMesses(accountId: string) {
  await connect();
  return Model.find({ "data.people.accountId": accountId }, { "data.name": 1 }).sort({ _id: 1 })
    .lean<Array<{ _id: string; data: Pick<Mess, "name"> }>>().exec();
}
export async function readInvitingMess(email: string, invite: string) {
  await connect();
  return Model.findOne({ "data.people": { $elemMatch: { email, invite, accountId: { $exists: false } } } }).lean<MessRecord>().exec();
}
export async function createMess(id: string, data: Mess) {
  await connect();
  await Model.updateOne({ _id: id }, { $setOnInsert: { revision: 0, data } }, { upsert: true });
  return readMess(id);
}
export async function writeMess(id: string, revision: number, data: Mess | null) {
  const filter = { _id: id, revision };
  if (data === null) return (await Model.deleteOne(filter)).deletedCount === 1;
  return (await Model.updateOne(filter, { $set: { data }, $inc: { revision: 1 } })).modifiedCount === 1;
}
