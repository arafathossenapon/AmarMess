import { z } from "zod";
import { auth } from "../../../lib/store";
import { pushConfigured, pushDevices } from "../../../lib/push";

const endpoint = z.url().max(2048).refine(value => {
  const url = new URL(value);
  return url.protocol === "https:" && !url.port && !url.username && !url.password &&
    (url.hostname === "fcm.googleapis.com" || url.hostname === "updates.push.services.mozilla.com" ||
      url.hostname === "web.push.apple.com" || url.hostname.endsWith(".push.apple.com"));
});
const input = z.union([
  z.object({ endpoint, remove: z.literal(true) }),
  z.object({ endpoint, check: z.literal(true) }),
  z.object({ endpoint, keys: z.object({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  }) }),
]);

export function GET() {
  return Response.json({ key: pushConfigured() ? process.env.WEB_PUSH_PUBLIC_KEY : null }, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(process.env.BETTER_AUTH_URL!).origin) {
    return new Response(null, { status: 403 });
  }
  const session = await (await auth()).api.getSession({ headers: request.headers });
  if (!session) return new Response(null, { status: 401 });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  const device = parsed.data;
  const account = session.user;
  if ("check" in device) {
    const registered = await pushDevices().findOne({ _id: device.endpoint, accountId: account.id }, { projection: { _id: 1 } });
    return new Response(null, { status: registered ? 204 : 404 });
  }
  if ("remove" in device) {
    await pushDevices().deleteOne({ endpoint: device.endpoint, accountId: account.id });
  } else {
    if (!pushConfigured()) return new Response(null, { status: 503 });
    await pushDevices().updateOne({ _id: device.endpoint }, { $set: {
      ...device, accountId: account.id, email: account.email.toLowerCase(),
      legacy: !account.workspaceRegistration, createdAt: new Date(account.createdAt).toISOString(),
    } }, { upsert: true });
  }
  return new Response(null, { status: 204 });
}
