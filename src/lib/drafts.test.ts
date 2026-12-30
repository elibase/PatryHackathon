import { assemble, generate } from "./generate";
import { test, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  formatEmail,
  referencesItem,
  checks,
  toneFor,
  initial,
  context,
  eligible,
  validate,
  due,
} from "./drafts";
import { parseWorkbook } from "./workbook";
import { applyChange } from "./changes";
const sample = test.skipIf(!process.env.RELAY_SAMPLE);
async function fixture(id: string) {
  const book = await parseWorkbook(
    Uint8Array.from(readFileSync(process.env.RELAY_SAMPLE!)).buffer,
    "sample.xlsx",
  );
  const row = book.items.find((r) => r["Item ID"] === id)!;
  const key = JSON.stringify([row["Owed by"], row.Organisation]);
  const c = context(book, key);
  const draft = {
    ...initial(book, key),
    subject: "Reminder",
    body: c.items.map((r) => r["Item ID"] + " " + due(r)).join("\n"),
  };
  return { book, row, key, c, draft };
}
sample("missing content warns, empty body blocks approval", async () => {
  const { book, c, draft } = await fixture("OI-009");
  expect(eligible(c, validate(book, draft))).toBe(true);
  expect(eligible(c, { ...draft, body: "" })).toBe(false);
  const changed = { ...draft, body: "Please send the schedule." };
  expect(eligible(c, changed)).toBe(true);
  expect(checks(c, changed)[0].insert).toContain(due(c.items[0]));
  expect(toneFor(c, { ...draft, tone: "Professional" })).toBe("Professional");
});
sample("missing escalation contact permits preview only", async () => {
  const { book, draft } = await fixture("OI-011");
  expect(eligible(context(book, draft.key), validate(book, draft))).toBe(false);
});
sample(
  "changing the source revokes approval and workbook undo preserves later edits",
  async () => {
    const { book, row, draft } = await fixture("OI-009");
    book.drafts = [{ ...draft, approved: true }];
    const next = applyChange(book, {
      kind: "received",
      row: row._row,
      value: "2026-12-29",
    });
    expect(next.drafts![0].approved).toBe(false);
    next.drafts![0].body = "Later edit";
    expect(applyChange(next, { kind: "undo" }).drafts![0]).toMatchObject({
      body: "Later edit",
      approved: false,
    });
  },
);

test("generated email separates salutation, paragraphs and signature", () => {
  expect(formatEmail("Recipient", "Sender", ["First", "Second"])).toBe(
    "Dear Recipient,\n\nFirst\n\nSecond\n\nSincerely,\nSender",
  );
});

sample(
  "received shortcuts require a specific item in the saved draft",
  async () => {
    const { book, row, draft } = await fixture("OI-024");
    expect(referencesItem(draft, row, book.items)).toBe(true);
    expect(
      referencesItem({ ...draft, body: "OI-025 only" }, row, book.items),
    ).toBe(false);
    expect(referencesItem({ ...draft, body: "OI-0240" }, row, book.items)).toBe(
      false,
    );
    expect(referencesItem({ ...draft, body: row.Item }, row, book.items)).toBe(
      true,
    );
    expect(
      referencesItem({ ...draft, body: row.Item }, row, [
        ...book.items,
        { ...row, "Item ID": "other" },
      ]),
    ).toBe(false);
  },
);

sample(
  "reject swapped dates, missing or duplicate IDs, unknown IDs and invented deadlines",
  async () => {
    const { c, draft } = await fixture("OI-024");
    const items = c.items.map((r) => ({ id: r["Item ID"], due: due(r) }));
    const output = {
      subject: "Outstanding items",
      opening: "Please review the outstanding items.",
      request: "Could you confirm delivery dates?",
      items,
    };
    const generated = assemble(c, output);
    expect(checks(c, { ...draft, ...generated })).toEqual([]);
    const swapped = items.map((x, i) => ({ ...x, due: items[1 - i].due }));
    for (const bad of [
      swapped,
      items.slice(1),
      [items[0], items[0]],
      [items[0], { ...items[1], id: "OI-999" }],
    ])
      expect(() => assemble(c, { ...output, items: bad })).toThrow();
    for (const request of [
      "Provide a delivery date by the end of the day.",
      "Please confirm delivery dates by Friday.",
      "Confirm delivery dates before Jan 1, 2030.",
    ])
      expect(() => assemble(c, { ...output, request })).toThrow();
    const body = swapped.map((x) => x.id + " due " + x.due).join(" and ");
    expect(eligible(c, { ...draft, body })).toBe(false);
  },
);
sample("partial receipt invalidates drafts until corrected", async () => {
  const { book, row, draft, key } = await fixture("OI-024");
  book.drafts = [{ ...draft, approved: true }];
  const edited = applyChange(book, {
    kind: "received",
    row: row._row,
    value: "2026-12-29",
  });
  const c = context(edited, key);
  const old = edited.drafts![0];
  expect(old.stale).toBe(true);
  expect(eligible(c, old)).toBe(false);
  expect(
    eligible(
      c,
      validate(edited, { ...old, body: old.body + " Please advise." }),
    ),
  ).toBe(false);
  expect(
    eligible(
      c,
      validate(edited, {
        ...old,
        body: "OI-025 due Dec 22, 2026. Please confirm a delivery date.",
      }),
    ),
  ).toBe(true);
});
sample(
  "escalation output retains workbook dependencies and excludes waiting items",
  async () => {
    const { c, draft } = await fixture("OI-005");
    const output = assemble(c, {
      subject: "Request for update",
      opening: "I am following up.",
      items: c.items.map((r) => ({ id: r["Item ID"], due: due(r) })),
      request: "Please confirm a delivery date.",
    });
    expect(output.body).toContain("This is holding up Foundation permit.");
    expect(output.body).not.toContain("OI-006");
    expect(eligible(c, { ...draft, ...output })).toBe(true);
  },
);

sample(
  "missing key, provider limits and malformed output preserve manual text without automatic retries",
  async () => {
    const { c, draft } = await fixture("OI-009");
    const before = structuredClone(draft);
    const send = vi.fn();
    vi.stubGlobal("fetch", send);
    try {
      vi.stubEnv("API_KEY", "");
      expect((await generate(c, draft, "")).status).toBe(400);
      expect(send).not.toHaveBeenCalled();
      vi.stubEnv("API_KEY", "local-test-only");
      send.mockResolvedValueOnce(new Response(null, { status: 429 }));
      expect((await (await generate(c, draft, "")).json()).error).toContain(
        "quota",
      );
      expect(send).toHaveBeenCalledTimes(1);
      send.mockResolvedValueOnce(Response.json({ candidates: [] }));
      expect((await generate(c, draft, "")).status).toBe(502);
      expect(send).toHaveBeenCalledTimes(2);
      expect(draft).toEqual(before);
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  },
);
sample(
  "unsupported timing or claims fail before reaching the editor",
  async () => {
    const { c } = await fixture("OI-009");
    for (const opening of [
      "Please send this by the end of the day.",
      "We need this for an upcoming filing.",
      "The delay is critically impacting our schedule.",
    ]) {
      expect(() =>
        assemble(c, {
          subject: "Follow-up",
          opening,
          items: c.items.map((r) => ({ id: r["Item ID"], due: due(r) })),
          request: "Could you send the item?",
        }),
      ).toThrow();
    }
  },
);

sample(
  "Longer rejects a paraphrase and accepts an expanded reminder with the same facts",
  async () => {
    const { c, draft } = await fixture("OI-009");
    const output = {
      subject: "Schedule request",
      opening: "I am following up on the outstanding schedule.",
      items: c.items.map((r) => ({ id: r["Item ID"], due: due(r) })),
      request: "Could you send it over?",
    };
    const original = { ...draft, ...assemble(c, output) };
    const send = vi.fn(async (_url: string, options: RequestInit) => {
      const payload = JSON.parse(String(options.body));
      expect(payload.systemInstruction.parts[0].text).toContain(
        "Expand this draft substantially",
      );
      return Response.json({
        candidates: [
          { content: { parts: [{ text: JSON.stringify(output) }] } },
        ],
      });
    });
    vi.stubEnv("API_KEY", "offline-test");
    vi.stubGlobal("fetch", send);
    try {
      output.opening = "I am checking in on the outstanding schedule.";
      expect(
        (await generate(c, original, "Make the email longer.")).status,
      ).toBe(422);
      output.request +=
        " If you need any clarification on the requested format, please let me know. I would also appreciate a brief update on how the schedule is progressing.";
      const result = await generate(c, original, "Make the email longer.");
      expect(result.status).toBe(200);
      const expanded = await result.json();
      expect(expanded.body).toContain("(OI-009) was due on Dec 19, 2026.");
      expect(expanded.body).not.toContain("\u00b7");
      expect(checks(c, { ...original, ...expanded })).toEqual([]);
      expect(send).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  },
);
