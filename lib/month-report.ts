import type { Content, TDocumentDefinitions } from "pdfmake/interfaces";
import { quantity, summarize, totalMeals, type Mess, type Period } from "./domain";

export function monthReport(mess: Mess, period: Period): TDocumentDefinitions {
  const content: Content[] = [];
  const green = "#255c47";
  const { members, totals } = summarize(period, mess.people);
  const names = new Map(mess.people.map(person => [person.id, person.name]));
  const name = (id: string) => names.get(id) ?? "Member";
  const entries = [...period.entries].sort((a, b) => b.date.localeCompare(a.date));
  const costs = totals.food + totals.shared + totals.individual;
  function section(title: string, headers: string[], rows: string[][]) {
    content.push({
      margin: [0, 12, 0, 0],
      table: {
        headerRows: 2, keepWithHeaderRows: 1, widths: headers.map(() => "*"),
        body: [
          [{ text: title, colSpan: headers.length, fontSize: 13, color: green, margin: [0, 3, 0, 4] }, ...headers.slice(1).map(() => "")],
          headers.map(text => ({ text, color: "white", fillColor: green })),
          ...(rows.length ? rows : [[{ text: "No entries this period", colSpan: headers.length }, ...headers.slice(1).map(() => "")]]),
        ],
      },
      layout: { hLineWidth: () => 0, vLineWidth: () => 0, fillColor: row => row >= 2 && row % 2 === 0 ? "#f1f5ef" : null },
    });
  }
  content.push({ table: { widths: ["*"], body: [[{ stack: [
    { text: "AmarMess   /   Monthly accounts", fontSize: 10 },
    { text: mess.name, fontSize: 20 },
  ], color: "white", fillColor: green, margin: [8, 6, 8, 6] }]] }, layout: "noBorders" });
  section("Period overview", ["Accounting period", "From", "Through", "Currency"], [[period.name, period.start, period.end ?? "Active", "BDT"]]);
  section("Mess totals", ["Account", "Amount", "Account", "Amount"], [
    ["Cash balance", quantity(totals.balance), "Opening balance", quantity(totals.opening)],
    ["Total deposits", quantity(totals.deposits), "Total meals", quantity(totals.meals)],
    ["Meal costs", quantity(totals.food), "Meal rate", quantity(totals.rate)],
    ["Individual costs", quantity(totals.individual), "Shared costs", quantity(totals.shared)],
    ["Total costs", quantity(costs), "", ""],
  ]);
  section("Member summary", ["Member", "Meals", "Opening", "Deposits", "Total cost", "Balance"], mess.people.map(person => {
    const row = members[person.id];
    return [person.name, ...[row.meals, row.opening, row.deposits, row.expense, row.balance].map(quantity)];
  }));
  section("Daily meals", ["Date", "Member", "Breakfast", "Lunch", "Dinner", "Total"], entries.filter(e => e.kind === "meal").flatMap(e =>
    Object.entries(e.counts ?? {}).map(([id, c]) => [e.date, name(id), ...[c.breakfast, c.lunch, c.dinner, totalMeals(c)].map(quantity)])));
  section("Deposits", ["Date", "Member", "Amount", "Details"], entries.flatMap(e =>
    Object.entries(e.kind === "deposit" ? e.amounts ?? {} : e.credits ?? {}).map(([id, amount]) =>
      [e.date, name(id), quantity(amount), [e.kind === "food" ? "Shopper credit" : "", e.note].filter(Boolean).join(" - ")])));
  section("Meal costs", ["Date", "Shoppers", "Bazar list", "Amount"], entries.filter(e => e.kind === "food").map(e =>
    [e.date, (e.shoppers ?? []).map(name).join(", "), e.note ?? "", quantity(e.cost ?? 0)]));
  section("Individual costs", ["Date", "Member", "Details", "Amount"], entries.filter(e => e.kind === "individual").flatMap(e =>
    Object.entries(e.amounts ?? {}).map(([id, amount]) => [e.date, name(id), e.note ?? "", quantity(amount)])));
  section("Shared costs", ["Date", "Details", "Member shares (BDT)", "Total"], entries.filter(e => e.kind === "shared").map(e =>
    [e.date, e.note ?? "", Object.entries(e.amounts ?? {}).map(([id, amount]) => name(id) + "  " + quantity(amount)).join("\n"), quantity(e.cost ?? 0)]));
  return {
    pageSize: "A4", pageMargins: [36, 32, 36, 44], content,
    defaultStyle: { font: "Ledger", fontSize: 9, color: "#26372e" },
    footer: (page, pages) => ({ columns: ["AmarMess   /   Monthly accounts", { text: page + " / " + pages, alignment: "right" }], margin: [36, 10], fontSize: 8 }),
  };
}
