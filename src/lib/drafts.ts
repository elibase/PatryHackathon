import type { Book, Row } from "./workbook";
import { inspect } from "./register";

export type Draft = {
  key: string;
  sender: string;
  cc: string;
  subject: string;
  body: string;
  tone?: Tone;
  approved: boolean;
  source: string;
  stale?: boolean;
};
export function context(
  book: Book,
  key: string,
  choice = "",
  a = inspect(book),
) {
  const related = book.items.filter(
    (r) => JSON.stringify([r["Owed by"], r.Organisation]) === key,
  );
  const row = a.overdue.find(
    (r) => JSON.stringify([r["Owed by"], r.Organisation]) === key,
  );
  const plan = row ? a.plan(row, choice) : undefined;
  const items = plan?.items ?? [];
  const required = plan?.stage === "Escalation";
  const cc = plan?.cc ?? "";
  const source = JSON.stringify([items, plan?.stage, cc, plan?.blockers]);
  return {
    items,
    related,
    contactFor: (row: Row) => a.contacts.get(row),
    today: a.today,
    stageOf: (r: Row) => a.timings.get(r)?.stage,
    interval: book.settings.find((s) => s.Setting === "Days between reminders")
      ?.Value,
    threshold: book.settings.find(
      (s) => s.Setting === "Reminders before escalation",
    )?.Value,
    problemFor: (label: string) =>
      items.find((r) => a.issues.get(r)?.includes(label)),
    inactive:
      !items.length && related.some((r) => r.Status === "Received")
        ? "No reminder due · received items excluded"
        : "No reminder due",
    required,
    cc,
    source,
    stage: plan?.stage,
    sender: plan?.sender ?? "",
    senders: plan?.senders ?? [],
    blockers: plan?.blockers ?? [],
    to: items[0]?.Email ?? related[0]?.Email ?? "",
    name: JSON.parse(key)[0] as string,
  };
}
export type Context = ReturnType<typeof context>;
export function initial(book: Book, key: string, choice = ""): Draft {
  const c = context(book, key, choice);
  return {
    key,
    cc: c.cc,
    sender: c.sender,
    subject: "",
    body: "",
    source: c.source,

    approved: false,
  };
}
export function refresh(book: Book) {
  if (!book.drafts?.length) return book;
  const a = inspect(book);
  book.drafts = book.drafts.map((d) => {
    const c = context(book, d.key, d.sender, a);
    const previous = JSON.parse(d.source)[0] as Row[];
    const facts = (rows: Row[]) =>
      JSON.stringify(
        rows.map((r) => [
          r["Item ID"],
          r.Project,
          r.Item,
          r["Date due"],
          r.Blocking,
          r["Requested by"],
          r["Reminders sent"],
        ]),
      );
    const changed = facts(previous) !== facts(c.items);
    return c.source === d.source
      ? d
      : {
          ...d,
          stale: !!d.body.trim() && (d.stale || changed),
          source: c.source,
          sender: c.items.length ? c.sender : d.sender,
          cc: c.required
            ? c.cc
            : JSON.parse(d.source)[1] === "Escalation"
              ? ""
              : d.cc,

          approved: false,
        };
  });
  return book;
}
export function due(r: Row) {
  return new Date(r["Date due"]).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export const styles = {
  Friendly: "Warm and conversational. Make a polite request.",
  Professional: "Neutral and concise. Use clear business language.",
  Firm: "Direct and respectful. Emphasize urgency and accountability.",
};
export type Tone = keyof typeof styles;
export function toneFor(c: Context, d: Draft): Tone {
  return d.tone && Object.hasOwn(styles, d.tone)
    ? d.tone
    : c.stage === "Friendly"
      ? "Friendly"
      : "Firm";
}
export type Issue = { label: string; insert?: string; warning?: boolean };
export function checks(c: Context, d: Draft) {
  const issues: Issue[] = c.blockers.map((label) => ({ label }));
  if (!c.items.length) return [{ label: c.inactive }] as Issue[];
  if (!c.sender && c.senders.length > 1)
    issues.push({ label: "Choose a requester in From" });
  if (!c.required && d.cc && !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(d.cc))
    issues.push({ label: "Check CC address" });
  if (c.required && c.cc !== d.cc)
    issues.push({ label: "Required escalation CC" });
  if (!d.subject.trim()) issues.push({ label: "Enter a subject" });
  const text = d.body.trim().toLowerCase();
  if (!text) {
    issues.push({ label: "Write an email" });
    return issues;
  }
  if (d.stale)
    issues.push({
      label: "Source items changed. Edit the message or update the draft.",
    });
  const tokens: string[] =
    (d.subject + "\n" + d.body).match(/\bOI-\d+\b/gi) ?? [];
  for (const id of new Set(tokens))
    if (!c.items.some((r) => r["Item ID"].toLowerCase() === id.toLowerCase()))
      issues.push({ label: "Remove " + id + " - no reminder due" });
  const allDates = (s: string) =>
    s.match(/\b(?:[A-Za-z]{3,9} \d{1,2},? \d{4}|\d{4}-\d\d-\d\d)\b/g) ?? [];
  const normalized = (s: string) => Date.parse(s);
  const datesFor = (r: Row) =>
    [
      due(r),
      r["Date due"],
      new Date(r["Date due"]).toLocaleDateString("en-US", {
        timeZone: "UTC",
        month: "long",
        day: "numeric",
        year: "numeric",
      }),
    ].map((x) => x.toLowerCase());
  const known = c.items.flatMap(datesFor);
  for (const date of new Set(allDates(d.body)))
    if (
      !known.includes(date.toLowerCase()) &&
      Number.isFinite(normalized(date))
    )
      issues.push({ label: "Check this date against the workbook: " + date });
  const has = (s: string) => !!s && text.includes(s.toLowerCase());
  for (const r of c.items) {
    const named = has(r.Item) || has(r["Item ID"]);
    const ownDates = datesFor(r);
    const parts = d.body
      .split(/\n|(?=\bOI-\d+\b)/i)
      .filter(
        (part) =>
          part.toLowerCase().includes(r["Item ID"].toLowerCase()) ||
          part.toLowerCase().includes(r.Item.toLowerCase()),
      );
    const local = parts.flatMap(allDates);
    if (
      local.some(
        (date) =>
          known.includes(date.toLowerCase()) &&
          !ownDates.includes(date.toLowerCase()),
      )
    ) {
      issues.push({
        label: r["Item ID"] + " - Wrong due date. Expected " + due(r),
        insert: due(r),
      });
    }
    const dated = ownDates.some(has);
    const missing = [!named && r.Item, !dated && "due " + due(r)]
      .filter(Boolean)
      .join(" - ");
    if (missing)
      issues.push({
        label:
          r["Item ID"] +
          " - Missing " +
          (!named && !dated
            ? "item and due date"
            : !named
              ? "item"
              : "due date") +
          " for " +
          r.Item,
        insert: missing,
        warning: true,
      });
    if (c.required && r.Blocking && !has(r.Blocking))
      issues.push({
        label: r["Item ID"] + " - Check the impact on " + r.Blocking,
        insert: "This is holding up " + r.Blocking + ".",
        warning: true,
      });
  }
  if (
    c.stage !== "Friendly" &&
    !/delivery date|expected date|when|timeline|arrival date|completion date|provide.{0,30}date/.test(
      text,
    )
  )
    issues.push({
      label: "Ask for a delivery date",
      insert: "Could you confirm the expected delivery date?",
      warning: true,
    });
  for (const r of c.related)
    if (
      !c.items.includes(r) &&
      !tokens.includes(r["Item ID"]) &&
      referencesItem(d, r, c.related)
    )
      issues.push({ label: "Remove " + r["Item ID"] + " - no reminder due" });
  return issues;
}
export function formatEmail(name: string, sender: string, paragraphs: unknown) {
  if (
    !Array.isArray(paragraphs) ||
    !paragraphs.length ||
    paragraphs.some((p) => typeof p !== "string" || !p.trim())
  )
    throw Error("Invalid paragraphs");
  return [
    "Dear " + name + ",",
    ...paragraphs.map((p) => p.trim()),
    "Sincerely,\n" + sender,
  ].join("\n\n");
}
export function eligible(c: Context, d: Draft) {
  return (
    !d.approved && !!c.sender && !!c.to && checks(c, d).every((x) => x.warning)
  );
}
export function validate(book: Book, input: Draft) {
  if (
    !input ||
    [input.key, input.sender, input.cc, input.subject, input.body].some(
      (s) => typeof s !== "string" || s.length > 16000,
    ) ||
    /[\r\n]/.test(input.subject)
  )
    throw Error("Check draft fields and length.");
  const { key, sender, cc, subject, body } = input;
  const c = context(book, key, sender);
  if (!c.items.length || (c.required && c.cc !== cc))
    throw Error("Check the current recipient and CC.");
  const draft = {
    key,
    sender,
    cc,
    subject,
    body,
    source: c.source,
    approved: false,
    tone: toneFor(c, input),
    stale:
      book.drafts?.some(
        (prev) => prev.key === key && prev.stale && prev.body === body,
      ) ?? false,
  };
  return draft;
}

// A recipient can have several reminders over time. Only link the item
// when the saved text identifies it, including drafts predating this check.
export function referencesItem(d: Draft, row: Row, items: Row[]) {
  if (d.key !== JSON.stringify([row["Owed by"], row.Organisation]))
    return false;
  const text = (d.subject + "\n" + d.body).replace(/\s+/g, " ");
  const matches = (value: string) => {
    if (!value?.trim()) return false;
    const escaped = value
      .trim()
      .replace(/\s+/g, " ")
      .replace(/[.*+?^$()|[\]\\]/g, "\\$&");
    return new RegExp(
      "(?:^|[^\\p{L}\\p{N}_-])" + escaped + "(?=$|[^\\p{L}\\p{N}_-])",
      "iu",
    ).test(text);
  };
  const same = items.filter(
    (r) =>
      r["Owed by"] === row["Owed by"] && r.Organisation === row.Organisation,
  );
  return (["Item ID", "Item"] as const).some(
    (field) =>
      matches(row[field]) &&
      same.filter(
        (r) =>
          r[field]?.trim().toLowerCase() === row[field].trim().toLowerCase(),
      ).length === 1,
  );
}
