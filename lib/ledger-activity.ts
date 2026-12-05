import { money, quantity, totalMeals, zero, type Entry } from "./domain";

export function receivesLedgerActivity(entry: Entry, memberId: string) {
  return entry.kind === "food" || Object.hasOwn(entry.amounts ?? {}, memberId) ||
    Object.hasOwn(entry.counts ?? {}, memberId);
}

export function ledgerActivity(entry: Entry, memberId: string) {
  const amount = entry.amounts?.[memberId] ?? 0;
  const credit = entry.credits?.[memberId] ?? 0;
  const messages: Record<Entry["kind"], () => string> = {
    meal: () => quantity(totalMeals(entry.counts?.[memberId] ?? zero)) + " meals recorded for you",
    deposit: () => money(Math.abs(amount)) + (amount < 0 ? " deducted from your deposits" : " added to your deposits"),
    food: () => money(entry.cost ?? 0) + (entry.shoppers?.includes(memberId) ? " spent on a bazar you shopped for" : " recorded as meal cost"),
    shared: () => money(amount) + " charged to you for a shared expense",
    individual: () => money(amount) + " charged to you for an individual expense",
  };
  return {
    message: messages[entry.kind](),
    note: entry.note,
    credit: credit > 0 ? money(credit) + " credited to your deposits" : undefined,
  };
}

export function ledgerPushBody(entry: Entry, memberId: string, change: "added" | "updated" | "removed") {
  const removed = change === "removed" || !receivesLedgerActivity(entry, memberId);
  const { message, note, credit } = ledgerActivity(entry, memberId);
  const labels = { meal: "Meal", deposit: "Deposit", food: "Meal cost", shared: "Shared cost", individual: "Individual cost" };
  if (removed) return labels[entry.kind] + " no longer applies to you";
  const summary = change === "updated" ? labels[entry.kind] + " updated · " + message : message;
  return [summary, credit, note?.trim()].filter(Boolean).join("\n").slice(0, 420);
}
