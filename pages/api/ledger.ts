import { waitUntil } from "@vercel/functions";
import { pushConfigured, sendLedgerPush } from "../../lib/push";
import express from "express";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { auth, createMess, issueMemberReset, legacyMessId, listAccountMesses, readInvitingMess, readMess, writeMess, writeEntries, hasAccountRevision, readCurrentLedger } from "../../lib/store";
import { importLedger, importSchema } from "../../lib/ledger-import";
import { hashCode } from "../../lib/invite";
import { activePeriod, dhakaNow, profilePhotoBytes, split, summarize, type Entry, type Mess, type Permission } from "../../lib/domain";

export const config = { api: { bodyParser: false, responseLimit: false } };
const api = express();
api.disable("x-powered-by");
api.use(express.json({ limit: "128kb" }));
api.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

const id = z.string().uuid();
const date = z.iso.date();
const title = z.string().trim().min(2).max(90);
const units = z.number().int().min(0).max(10000);
const counts = z.object({ breakfast: units, lunch: units, dinner: units });
const cash = z.number().int().min(1).max(100000000);
const text = z.string().max(500).optional();
const permissions = z.array(z.enum(["deposit", "meal", "expense"])).max(3);
const photoPrefix = "data:image/jpeg;base64,";
const profilePhoto = z.string().max(photoPrefix.length + 4 * Math.ceil(profilePhotoBytes / 3)).refine(value => {
  if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) return false;
  const bytes = Buffer.from(value.slice(photoPrefix.length), "base64");
  return bytes.length >= 5 && bytes.length <= profilePhotoBytes &&
    bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 &&
    bytes.at(-2) === 255 && bytes.at(-1) === 217;
});
const actions = z.discriminatedUnion("op", [
  z.object({ op: z.literal("setup"), name: title, workspaceId: id }),
  z.object({ op: z.literal("join"), code: z.string().trim().regex(/^[A-Za-z0-9_-]{24}$/) }),
  z.object({ op: z.literal("import"), ledger: importSchema }),
  z.object({ op: z.literal("settings"), name: title }),
  z.object({ op: z.literal("period"), name: title, start: date, carry: z.boolean() }),
  z.object({ op: z.literal("rename"), name: title }),
  z.object({ op: z.literal("member"), name: title, email: z.email().max(254), phone: z.string().max(32).optional() }),
  z.object({ op: z.literal("permissions"), member: id, permissions }),
  z.object({ op: z.literal("manager"), member: id }),
  z.object({ op: z.literal("memberReset"), member: id }),
  z.object({ op: z.literal("profile"), name: title, phone: z.string().max(32) }),
  z.object({ op: z.literal("profileLanguage"), language: z.enum(["en", "bn"]) }),
  z.object({ op: z.literal("profilePhoto"), photo: profilePhoto.nullable() }),
  z.object({ op: z.literal("delete"), name: title }),
  z.object({ op: z.literal("bazar"), member: id, date, remove: z.boolean() }),
  z.object({ op: z.literal("deposit"), date, member: id, amount: z.number().int().min(-100000000).max(100000000), note: text }),
  z.object({ op: z.literal("meal"), date, counts: z.record(id, counts) }),
  z.object({ op: z.literal("updateMeal"), entry: id, member: id, counts }),
  z.object({ op: z.literal("mealDefaults"), counts }),
  z.object({ op: z.literal("food"), date, cost: cash, shoppers: z.array(id).min(1), credit: z.boolean(), note: text }),
  z.object({ op: z.literal("shared"), date, cost: cash, members: z.array(id).min(1), note: text }),
  z.object({ op: z.literal("individual"), date, amounts: z.record(id, cash), note: text }),
  z.object({ op: z.literal("updateDeposit"), entry: id, amounts: z.record(id, z.number().int().min(-100000000).max(100000000)), note: text }),
  z.object({ op: z.literal("updateExpense"), entry: id, changes: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("food"), cost: cash, note: text }),
    z.object({ kind: z.literal("shared"), cost: cash, members: z.array(id).min(1).optional(), note: text }),
    z.object({ kind: z.literal("individual"), amounts: z.record(id, cash), note: text }),
  ]) }),
  z.object({ op: z.literal("removeEntry"), entry: id }),
]);
class InputError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
function check(condition: unknown, message: string, status = 400): asserts condition {
  if (!condition) throw new InputError(message, status);
}
function publicMess(mess: Mess) {
  return { ...mess, people: mess.people.map(({ invite, accountId, ...person }) => person) };
}
api.all("/api/ledger", async (req, res) => {
  const session = await (await auth()).api.getSession({ headers: new Headers(req.headers as Record<string, string>) });
  check(session, "Please sign in.", 401);
  const account = session.user;
  const email = account.email.toLowerCase();
  const belongs = (person: Mess["people"][number], workspaceId: string) =>
    person.accountId === account.id || (
      workspaceId === legacyMessId && !person.accountId && !account.workspaceRegistration && person.email === email &&
      (!person.joinedAfter || new Date(account.createdAt).toISOString() >= person.joinedAfter)
    );
  const isLegacyOwner = (workspaceId: string) => workspaceId === legacyMessId &&
    !account.workspaceRegistration && email === process.env.MESS_SETUP_EMAIL?.trim().toLowerCase();
  async function workspaces() {
    const owned = (await listAccountMesses(account.id)).map(record => ({ id: record._id, name: record.data.name }));
    if (!account.workspaceRegistration && !owned.some(item => item.id === legacyMessId)) {
      const legacy = await readMess(legacyMessId);
      if (legacy?.data.people.some(person => belongs(person, legacyMessId))) {
        owned.unshift({ id: legacyMessId, name: legacy.data.name });
      }
    }
    return owned;
  }
  function workspaceResponse(record: { _id: string; revision: number; data: Mess }, member: string) {
    return { revision: record.revision, mess: publicMess(record.data), member, workspaceId: record._id, owner: isLegacyOwner(record._id) };
  }

  check(req.method === "GET" || req.method === "POST", "Method not allowed.", 405);
  const a = req.method === "POST" ? actions.parse(req.body) : null;
  if (a) check(req.get("origin") === new URL(process.env.BETTER_AUTH_URL!).origin, "Invalid request origin.", 403);
  if (a?.op === "setup") {
    const member = randomUUID();
    const workspaceId = a.workspaceId;
    const mess: Mess = {
      name: a.name, manager: member, people: [{ id: member, name: account.name, email, accountId: account.id, permissions: [] }],
      periods: [], requests: [], bazar: [], cutoff: "10:00",
    };
    const record = await createMess(workspaceId, mess);
    const creator = record?.data.people.find(person => person.accountId === account.id);
    check(record && creator && creator.id === record.data.manager, "This mess could not be created.", 409);
    return res.json({ ...workspaceResponse(record, creator.id), workspaces: await workspaces() });
  }
  if (a?.op === "join") {
    const invite = hashCode(a.code);
    const record = await readInvitingMess(email, invite);
    const person = record?.data.people.find(person => person.email === email && person.invite === invite && !person.accountId);
    check(record && person, "This invitation is invalid, already used, or for a different email.");
    person.accountId = account.id;
    delete person.invite;
    check(await writeMess(record._id, record.revision, record.data), "The ledger changed. Reload and try again.", 409);
    record.revision++;
    return res.json({ ...workspaceResponse(record, person.id), workspaces: await workspaces() });
  }
  const requestedId = req.get("x-mess-id");
  if (requestedId) check(requestedId === legacyMessId || id.safeParse(requestedId).success, "Invalid mess.");
  const known = req.get("x-ledger-revision");
  if (!a && requestedId && known && /^\d+$/.test(known)) {
    const legacyEmail = requestedId === legacyMessId && !account.workspaceRegistration ? email : undefined;
    if (await hasAccountRevision(requestedId, account.id, Number(known), legacyEmail, new Date(account.createdAt).toISOString())) {
      return res.status(204).end();
    }
  }
  const available = a ? [] : await workspaces();
  const workspaceId = requestedId ?? (a ? undefined : available[0]?.id);
  if (!workspaceId && !a) return res.json({ mess: null, workspaceId: null, workspaces: available });
  check(workspaceId, "Choose a mess first.");
  const append = !!a && ["deposit", "food", "shared", "individual"].includes(a.op);
  const entryChange = !!a && (append || ["meal", "updateMeal", "updateDeposit", "updateExpense", "removeEntry"].includes(a.op));
  let initialPeriod: string | undefined;
  for (let attempt = 0; ; attempt++) {
    const partial = entryChange && attempt === 0 && known && String(Number(known)) === known && Number.isSafeInteger(Number(known))
      ? await readCurrentLedger(workspaceId, Number(known)) : null;
    const record = partial ?? await readMess(workspaceId);
    const user = record?.data.people.find(person => belongs(person, workspaceId));
    check(record && user, "This account is not a member of the mess.", 403);
    const mess = record.data;
    const owner = isLegacyOwner(workspaceId);
    if (!a) return res.json({ ...workspaceResponse(record, user.id), workspaces: available });
    const manager = mess.manager === user.id;
    const allows = (permission: Permission) => manager || user.permissions.includes(permission);
    const manage = () => check(manager, "Only the manager can do this.", 403);
    const member = (key: string) => {
      const person = mess.people.find(person => person.id === key);
      check(person, "Member not found.");
      return person;
    };
    const period = activePeriod(mess);
    if (!attempt) initialPeriod = period?.id;
    else check(initialPeriod === period?.id, "The active period changed. Reload and try again.", 409);
    const now = dhakaNow();
    const current = () => {
      check(period, "Start an accounting period first.");
      return period;
    };
    const ledgerDate = (day: string) => check(day >= current().start && day <= now.date, "Choose a date in the active period through today.");
    const previousEntry = "entry" in a ? period?.entries.find(row => row.id === a.entry) : undefined;
    const previous = previousEntry && { ...previousEntry };
    let added: Entry | undefined;
    const entry = (data: Omit<Entry, "id" | "actor" | "createdAt">) => {
      ledgerDate(data.date);
      added = { ...data, id: randomUUID(), actor: user.id, createdAt: new Date().toISOString() };
      current().entries.push(added);
    };
    let invitation: string | undefined;
    switch (a.op) {
      case "import": {
        manage();
        const error = importLedger(mess, a.ledger, user, now.date);
        check(!error, error ?? "");
        break;
      }
      case "settings": manage(); mess.name = a.name; break;
      case "rename": manage(); current().name = a.name; break;
      case "period": {
        manage();
        check(a.start <= now.date, "The start date cannot be in the future.");
        let opening: Record<string, number> = {};
        if (period) {
          check(a.start > period.start && !period.entries.some(row => row.date >= a.start), "Start after the current period and its last ledger entry.");
          const { members, totals } = summarize(period, mess.people);
          check(!totals.food || totals.meals, "Record meals before closing a period with meal costs.");
          const lastDay = new Date(a.start + "T00:00:00Z");
          lastDay.setUTCDate(lastDay.getUTCDate() - 1);
          period.end = lastDay.toISOString().slice(0, 10);
          if (a.carry) opening = Object.fromEntries(Object.entries(members).map(([key, value]) => [key, value.balance]));
        }
        mess.periods.push({ id: randomUUID(), name: a.name, start: a.start, entries: [], opening });
        break;
      }
      case "member": {
        manage();
        const email = a.email.toLowerCase();
        check(!mess.people.some(person => person.email === email), "That email is already on the member list.");
        invitation = randomBytes(18).toString("base64url");
        mess.people.push({ id: randomUUID(), name: a.name, email, phone: a.phone, permissions: [], invite: hashCode(invitation), joinedAfter: new Date().toISOString() });
        break;
      }
      case "permissions": manage(); member(a.member).permissions = [...new Set(a.permissions)]; break;
      case "memberReset": {
        check(owner, "Only the owner can issue password reset codes.", 403);
        check(req.get("origin") === new URL(process.env.BETTER_AUTH_URL!).origin, "Invalid request origin.", 403);
        const target = member(a.member);
        check(target.id !== user.id, "Use Profile to change your own password.");
        check(!target.accountId, "Owner reset codes are available only for original workspace accounts.");
        const reset = await issueMemberReset(target.email, target.joinedAfter);
        check(reset, "This member has no activated password account.");
        return res.json(reset);
      }
      case "manager": manage(); mess.manager = member(a.member).id; break;
      case "profile": user.name = a.name; user.phone = a.phone; break;
      case "profileLanguage": user.language = a.language; break;
      case "profilePhoto":
        if (a.photo === null) delete user.photo;
        else user.photo = a.photo;
        break;
      case "delete":
        manage();
        check(a.name === mess.name, "Enter the exact mess name.");
        check(await writeMess(workspaceId, record.revision, null), "The ledger changed. Reload and try again.", 409);
        return res.json({ mess: null, workspaceId: null, member: null, owner: false, workspaces: await workspaces() });
      case "bazar":
        check(manager || a.member === user.id, "You can change your own bazar dates.", 403);
        member(a.member);
        check(a.date >= current().start, "Choose a date in the active period.");
        mess.bazar = mess.bazar.filter(row => row.period !== current().id || row.member !== a.member || row.date !== a.date);
        if (!a.remove) mess.bazar.push({ member: a.member, period: current().id, date: a.date });
        break;
      case "deposit":
        check(allows("deposit"), "Deposit permission required.", 403);
        check(a.amount !== 0, "Enter a nonzero deposit.");
        entry({ kind: "deposit", date: a.date, note: a.note, amounts: { [member(a.member).id]: a.amount } });
        break;
      case "mealDefaults":
        check(allows("meal"), "Meal permission required.", 403);
        mess.mealDefaults = a.counts;
        break;
      case "meal": {
        check(allows("meal"), "Meal permission required.", 403);
        check(Object.keys(a.counts).length, "Select at least one member.");
        for (const key of Object.keys(a.counts)) member(key);
        ledgerDate(a.date);
        for (const row of current().entries) {
          if (row.kind === "meal" && row.date === a.date && row.counts) {
            for (const key of Object.keys(a.counts)) delete row.counts[key];
          }
        }
        current().entries = current().entries.filter(row => row.kind !== "meal" || Object.keys(row.counts ?? {}).length);
        entry({ kind: "meal", date: a.date, counts: a.counts });
        break;
      }
      case "updateMeal": {
        manage();
        const meal = current().entries.find(row => row.id === a.entry && row.kind === "meal");
        check(meal?.counts?.[a.member], "Meal entry not found.");
        meal.counts[a.member] = a.counts;
        break;
      }
      case "food": {
        check(allows("expense"), "Expense permission required.", 403);
        const shoppers = [...new Set(a.shoppers)].map(key => member(key).id);
        const credits = a.credit ? split(a.cost, Object.fromEntries(shoppers.map(key => [key, 1]))) : undefined;
        entry({ kind: "food", date: a.date, note: a.note, cost: a.cost, shoppers, credits });
        break;
      }
      case "shared":
        check(allows("expense"), "Expense permission required.", 403);
        entry({ kind: "shared", date: a.date, note: a.note, cost: a.cost, amounts: split(a.cost, Object.fromEntries(a.members.map(key => [member(key).id, 1]))) });
        break;
      case "individual":
        check(allows("expense"), "Expense permission required.", 403);
        check(Object.keys(a.amounts).length, "Enter an amount for at least one member.");
        Object.keys(a.amounts).forEach(member);
        entry({ kind: "individual", date: a.date, note: a.note, amounts: a.amounts });
        break;
      case "updateDeposit": {
        manage();
        const deposit = current().entries.find(row => row.id === a.entry && row.kind === "deposit");
        check(deposit?.amounts, "Deposit not found.");
        const members = Object.keys(deposit.amounts);
        check(Object.keys(a.amounts).length === members.length && members.every(id => a.amounts[id] !== undefined && a.amounts[id] !== 0), "Enter a nonzero amount for each member on this deposit.");
        deposit.amounts = a.amounts;
        deposit.note = a.note;
        break;
      }
      case "updateExpense": {
        manage();
        const changes = a.changes;
        const expense = current().entries.find(row => row.id === a.entry && row.kind === changes.kind);
        check(expense, "Expense not found.");
        if (changes.kind === "individual") {
          const members = Object.keys(changes.amounts);
          check(members.length, "Select at least one member.");
          members.forEach(member);
          expense.amounts = changes.amounts;
        } else if (changes.kind === "shared") {
          const previous = Object.keys(expense.amounts ?? {});
          const members = changes.members ? [...new Set(changes.members)] : previous;
          check(members.length, "Select at least one member.");
          members.forEach(member);
          if (expense.cost !== changes.cost || members.length !== previous.length || members.some(id => !previous.includes(id))) {
            expense.amounts = split(changes.cost, Object.fromEntries(members.map(id => [id, 1])));
          }
          expense.cost = changes.cost;
        } else if (expense.cost !== changes.cost) {
          if (Object.keys(expense.credits ?? {}).length) {
            expense.credits = split(changes.cost, Object.fromEntries(Object.keys(expense.credits!).map(id => [id, 1])));
          }
          expense.cost = changes.cost;
        }
        expense.note = changes.note;
        break;
      }
      case "removeEntry":
        manage();
        check(current().entries.some(row => row.id === a.entry), "Entry not found.");
        current().entries = current().entries.filter(row => row.id !== a.entry);
        break;
    }
    const saved = entryChange
      ? await writeEntries(workspaceId, record.revision, current().id, current().entries, append)
      : await writeMess(workspaceId, record.revision, mess);
    if (!saved && (append || a.op === "meal") && attempt < 6) {
      await new Promise(resolve => setTimeout(resolve, Math.random() * 5 * (attempt + 1)));
      continue;
    }
    check(saved, "The ledger changed. Reload and try again.", 409);
    const savedEntry = added ?? previousEntry;
    if (pushConfigured() && savedEntry) {
      const change = added ? "added" : a.op === "removeEntry" ? "removed" : "updated";
      const mealMember = a.op === "updateMeal" ? a.member : undefined;
      waitUntil(sendLedgerPush(workspaceId, mess, savedEntry, change, previous, mealMember)
        .catch(() => console.warn("Ledger push failed", savedEntry.kind, change)));
    }
    const baseRevision = record.revision++;
    if (entryChange && known === String(baseRevision)) {
      return res.json({ workspaceId, revision: record.revision, periodId: current().id,
        ...(append ? { appended: current().entries.at(-1) } : { entries: current().entries }) });
    }
    return res.json({ ...workspaceResponse(record, user.id), invitation });
  }
});
api.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (error instanceof InputError) return res.status(error.status).json({ error: error.message });
  if (error instanceof z.ZodError) return res.status(400).json({ error: "Check " + (error.issues[0]?.path.join(" / ") || "the submitted values") + "." });
  console.error(error instanceof Error ? error.name : "Ledger error");
  return res.status(500).json({ error: "The ledger service is unavailable." });
});
export default api;
