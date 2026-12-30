import type { Book, Row } from "./workbook";

export const order = [
  "Escalation",
  "Firm",
  "Friendly",
  "Waiting",
  "Check data",
] as const;
export type Stage = (typeof order)[number];
type Timing = { stage: Stage; daysLate: number; next?: string };
const day = 86400000;
const validDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s).toJSON()?.startsWith(s);
const address = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const person = (row: Row) => JSON.stringify([row["Owed by"], row.Organisation]);

function timing(
  row: Row,
  today: string,
  interval: number,
  threshold: number,
  warnings: string[],
): Timing {
  const daysLate = (Date.parse(today) - Date.parse(row["Date due"])) / day;
  const count = Number(row["Reminders sent"]);
  const last = row["Last reminder"];
  if (
    !/^\d+$/.test(row["Reminders sent"]) ||
    !Number.isSafeInteger(count) ||
    (count > 0 && !validDate(last)) ||
    (count === 0 && last) ||
    last > today
  ) {
    warnings.push("Check reminder count and last reminder date");
    return { stage: "Check data", daysLate };
  }
  if (last && (Date.parse(today) - Date.parse(last)) / day < interval) {
    const next = new Date(Date.parse(last) + interval * day).toJSON();
    if (!next) {
      warnings.push("Invalid reminder interval");
      return { stage: "Check data", daysLate };
    }
    return { stage: "Waiting", daysLate, next: next.slice(0, 10) };
  }
  return {
    stage: count >= threshold ? "Escalation" : count ? "Firm" : "Friendly",
    daysLate,
  };
}

export function inspect(book: Book) {
  const setting = (key: string) =>
    book.settings.find((s) => s.Setting === key)!.Value;
  const today = setting("Today");
  const interval = Number(setting("Days between reminders"));
  const threshold = Number(setting("Reminders before escalation"));
  const projects = new Set(book.items.map((r) => r.Project).filter(Boolean))
    .size;
  const issues = new Map<Row, string[]>();
  const timings = new Map<Row, Timing>();
  const contacts = new Map<Row, Row>();
  const ids = new Set<string>();
  const duplicates = new Set<string>();
  for (const row of book.items) {
    if (ids.has(row["Item ID"])) duplicates.add(row["Item ID"]);
    ids.add(row["Item ID"]);
  }
  for (const row of book.items) {
    const warnings: string[] = [];
    const due = row["Date due"];
    const matches = book.contacts.filter(
      (c) => c.Name === row["Owed by"] && c.Organisation === row.Organisation,
    );
    const contact = matches.length === 1 ? matches[0] : undefined;
    if (contact) contacts.set(row, contact);
    if (!row["Item ID"] || duplicates.has(row["Item ID"]))
      warnings.push("Missing or duplicate ID");
    if (!row.Item || !row.Project || !row.Status)
      warnings.push("Incomplete record");
    if (row.Status.toLowerCase() === "open") {
      if (!row["Requested by"]) warnings.push("Missing requester");
      if (row["Date received"]) warnings.push("Open item has a received date");
      if (!due) warnings.push("Missing due date");
      else if (!validDate(due)) warnings.push("Invalid due date");
      else {
        if (due < today)
          timings.set(row, timing(row, today, interval, threshold, warnings));
        if (row["Date requested"] > due) warnings.push("Due before requested");
      }
      if (!contact)
        warnings.push(matches.length ? "Ambiguous contact" : "Unknown contact");
      if (!row.Email || !contact?.Email) warnings.push("Missing email");
      else if (!address(row.Email) || row.Email !== contact.Email)
        warnings.push("Invalid or mismatched email");
      if (
        timings.get(row)?.stage === "Escalation" &&
        (!contact?.["Escalation contact"] ||
          !address(contact["Escalation email"]))
      ) {
        warnings.push("Missing escalation contact");
      }
    }
    if (warnings.length) issues.set(row, warnings);
  }

  const rank = (r: Row) => order.indexOf(timings.get(r)!.stage);
  const overdue = [...timings.keys()].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      a["Date due"].localeCompare(b["Date due"]) ||
      a["Item ID"].localeCompare(b["Item ID"]),
  );

  // Views may be filtered. Recipient plans always use the complete overdue set.
  function group(by: "Person" | "Project", rows = overdue) {
    const groups = new Map<
      string,
      { key: string; label: string; rows: Row[] }
    >();
    for (const row of rows) {
      const key = by === "Person" ? person(row) : row.Project;
      const label = by === "Person" ? row["Owed by"] : row.Project;
      if (!groups.has(key))
        groups.set(key, { key, label: label || "Unassigned", rows: [] });
      groups.get(key)!.rows.push(row);
    }
    return [...groups.values()];
  }

  const plans = new Map(
    group("Person").map(({ key, rows }) => {
      const items = rows.filter(
        (row) => !["Waiting", "Check data"].includes(timings.get(row)!.stage),
      );
      const stage = items.length ? timings.get(items[0])!.stage : undefined;
      const senders = [
        ...new Set(items.map((r) => r["Requested by"]).filter(Boolean)),
      ];
      const blockers = [...new Set(items.flatMap((r) => issues.get(r) ?? []))];
      const cc =
        stage === "Escalation"
          ? contacts.get(items[0])?.["Escalation email"]
          : undefined;
      return [key, { total: rows.length, items, stage, senders, blockers, cc }];
    }),
  );
  function plan(row: Row, choice?: string) {
    const p = plans.get(person(row))!;
    const sender =
      p.senders.length === 1
        ? p.senders[0]
        : p.senders.find((s) => s === choice);
    return {
      ...p,
      sender,
      ready: Boolean(sender && p.stage && !p.blockers.length),
    };
  }
  return { today, projects, issues, overdue, timings, contacts, group, plan };
}
