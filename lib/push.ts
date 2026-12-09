import { sendNotification, type PushSubscription, type WebPushError } from "web-push";
import type { Filter } from "mongodb";
import type { Entry, Mess } from "./domain";
import { ledgerPushBody, receivesLedgerActivity } from "./ledger-activity";
import { databaseClient, database } from "./store";

type Device = PushSubscription & {
  _id: string; accountId: string; email: string; legacy: boolean; createdAt: string;
};
export const pushDevices = () => databaseClient().db(database()).collection<Device>("pushdevices");
export const pushConfigured = () => !!(process.env.WEB_PUSH_PUBLIC_KEY && process.env.WEB_PUSH_PRIVATE_KEY);

function sendPhonePush(device: PushSubscription, notification: { title: string; body: string; workspace?: string; category?: Entry["kind"] }) {
  return sendNotification(device, JSON.stringify(notification), {
    TTL: 300, urgency: "high", timeout: 4000,
    vapidDetails: { subject: new URL(process.env.BETTER_AUTH_URL!).origin,
      publicKey: process.env.WEB_PUSH_PUBLIC_KEY!, privateKey: process.env.WEB_PUSH_PRIVATE_KEY! },
  });
}

export function ledgerPushRecipients(mess: Mess, entry: Entry, previous?: Entry, mealMember?: string) {
  if (mealMember) return mess.people.filter(person => person.id === mealMember);
  return mess.people.filter(person => receivesLedgerActivity(entry, person.id) ||
    (previous && receivesLedgerActivity(previous, person.id)));
}

export async function sendLedgerPush(workspace: string, mess: Mess, entry: Entry,
  change: "added" | "updated" | "removed", previous?: Entry, mealMember?: string) {
  const recipients = ledgerPushRecipients(mess, entry, previous, mealMember);
  const accounts = recipients.flatMap<Filter<Device>>(person => person.accountId
    ? [{ accountId: person.accountId }]
    : workspace === "mess" ? [{ email: person.email, legacy: true, createdAt: { $gte: person.joinedAfter ?? "" } }] : []);
  if (!accounts.length) return;
  const devices = await pushDevices().find({ $or: accounts }).toArray();
  for (let index = 0; index < devices.length; index += 10) {
    await Promise.all(devices.slice(index, index + 10).map(async ({ endpoint, keys, accountId, email, legacy, createdAt }) => {
      const person = recipients.find(member => member.accountId
        ? member.accountId === accountId
        : workspace === "mess" && legacy && member.email === email && createdAt >= (member.joinedAfter ?? ""));
      if (!person) return;
      const notification = { title: "From " + mess.name, body: ledgerPushBody(entry, person.id, change), workspace, category: entry.kind };
      try {
        await sendPhonePush({ endpoint, keys }, notification);
      } catch (error) {
        const status = (error as WebPushError).statusCode;
        if (status === 404 || status === 410) await pushDevices().deleteOne({ endpoint, accountId });
        else console.warn("Web push delivery failed", status);
      }
    }));
  }
}
