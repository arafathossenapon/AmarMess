import { randomBytes } from "node:crypto";
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { MongoClient } from "mongodb";
import { minPasswordLength, type Entry, type Mess } from "./domain";
import { validCode } from "./invite";

const globalDb = globalThis as typeof globalThis & {
  messAuth?: ReturnType<typeof makeAuth>;
  messAuthClient?: MongoClient;

};
export const database = () => process.env.MONGODB_DB || "amarmess";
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
    emailAndPassword: { enabled: true, minPasswordLength, revokeSessionsOnPasswordReset: true },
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
export function databaseClient() {
  return globalDb.messAuthClient ??= new MongoClient(uri(), {
    serverSelectionTimeoutMS: 8000,
    maxPoolSize: 8,
  });
}
export async function auth() {
  const client = databaseClient();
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
type MessRecord = { _id: string; revision: number; data: Mess };
const ledger = () => databaseClient().db(database()).collection<MessRecord>("messledgers", { ignoreUndefined: true });

export async function readMess(id: string) {
  return ledger().findOne({ _id: id });
}
export async function listAccountMesses(accountId: string) {
  return ledger().find({ "data.people.accountId": accountId }, { projection: { "data.name": 1 }, sort: { _id: 1 } }).toArray();
}
export async function readInvitingMess(email: string, invite: string) {
  return ledger().findOne({ "data.people": { $elemMatch: { email, invite, accountId: { $exists: false } } } });
}
export async function createMess(id: string, data: Mess) {
  await ledger().createIndexes([{ key: { "data.people.accountId": 1 } }, { key: { "data.people.invite": 1 } }]);
  await ledger().updateOne({ _id: id }, { $setOnInsert: { revision: 0, data } }, { upsert: true });
  return readMess(id);
}
export async function writeMess(id: string, revision: number, data: Mess | null) {
  const filter = { _id: id, revision };
  if (data === null) return (await ledger().deleteOne(filter)).deletedCount === 1;
  return (await ledger().updateOne(filter, { $set: { data }, $inc: { revision: 1 } })).modifiedCount === 1;
}

export async function writeEntries(id: string, revision: number, periodId: string, entries: Entry[], append: boolean) {
  const path = "data.periods.$.entries";
  const change = append ? { $push: { [path]: entries[entries.length - 1] } } : { $set: { [path]: entries } };
  return (await ledger().updateOne({ _id: id, revision, "data.periods.id": periodId }, { ...change, $inc: { revision: 1 } } as import("mongodb").UpdateFilter<MessRecord>)).modifiedCount === 1;
}

export async function hasAccountRevision(id: string, accountId: string, revision: number, legacyEmail: string | undefined, createdAt: string) {
  const member = { "data.people.accountId": accountId };
  const access = legacyEmail ? { $or: [member, { "data.people": { $elemMatch: {
    accountId: { $exists: false }, email: legacyEmail,
    $or: [{ joinedAfter: { $exists: false } }, { joinedAfter: { $lte: createdAt } }],
  } } }] } : member;
  return ledger().findOne({ _id: id, revision, ...access }, { projection: { _id: 1 } });
}

export async function readCurrentLedger(id: string, revision: number) {
  return ledger().findOne({ _id: id, revision }, { projection: {
    revision: 1, "data.name": 1, "data.manager": 1, "data.people.id": 1, "data.people.permissions": 1,
    "data.people.accountId": 1, "data.people.email": 1, "data.people.joinedAfter": 1,
    "data.periods": { $slice: -1 },
  } });
}
