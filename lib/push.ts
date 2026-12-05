import { sendNotification, type PushSubscription, type WebPushError } from "web-push";
import type { Filter } from "mongodb";
import type { Entry, Mess } from "./domain";
import { databaseClient, database } from "./store";

type Device = PushSubscription & {
  _id: string; accountId: string; email: string; legacy: boolean; createdAt: string;
};
export const pushDevices = () => databaseClient().db(database()).collection<Device>("pushdevices");
export const pushConfigured = () => !!(process.env.WEB_PUSH_PUBLIC_KEY && process.env.WEB_PUSH_PRIVATE_KEY);

export function sendPhonePush(device: PushSubscription, notification: { body: string; workspace?: string; category?: Entry["kind"] }) {
  return sendNotification(device, JSON.stringify(notification), {
    TTL: 300, timeout: 4000,
    vapidDetails: { subject: new URL(process.env.BETTER_AUTH_URL!).origin,
      publicKey: process.env.WEB_PUSH_PUBLIC_KEY!, privateKey: process.env.WEB_PUSH_PRIVATE_KEY! },
  });
}

export async function sendLedgerPush(workspace: string, mess: Mess, entry: Entry, actor: string) {
  const recipients = mess.people.filter(person => person.id !== actor &&
    (entry.kind === "food" || person.id in (entry.amounts ?? {}) || person.id in (entry.counts ?? {})));
  const accounts = recipients.flatMap<Filter<Device>>(person => person.accountId
    ? [{ accountId: person.accountId }]
    : workspace === "mess" ? [{ email: person.email, legacy: true, createdAt: { $gte: person.joinedAfter ?? "" } }] : []);
  if (!accounts.length) return;
  const devices = await pushDevices().find({ $or: accounts }).toArray();
  const labels = { meal: "Meal recorded", deposit: "Deposit recorded", food: "Meal cost recorded",
    shared: "Shared cost recorded", individual: "Individual cost recorded" };
  const notification = { body: labels[entry.kind], workspace, category: entry.kind };
  for (let index = 0; index < devices.length; index += 10) {
    await Promise.all(devices.slice(index, index + 10).map(async ({ endpoint, keys, accountId }) => {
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
