import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { parseWorkbook } from "./workbook";
import { initial, context, checks, eligible } from "./drafts";
import { generate } from "./generate";

// Explicit opt-in only. No app database or user drafts are loaded.
test.skipIf(process.env.RELAY_LIVE !== "official-six")(
  "official workbook evaluation",
  async () => {
    const bytes = readFileSync(process.env.RELAY_SAMPLE!);
    if (
      createHash("sha256").update(bytes).digest("hex") !==
      "cd4267d2261a9093c2c397488c4b8e272cfdc67e0bb8cb7b7a7aab90d7fc924b"
    )
      throw Error("Use the unchanged project workbook.");
    const book = await parseWorkbook(
      Uint8Array.from(bytes).buffer,
      "sample.xlsx",
    );
    if (book.items.length !== 42 || book.contacts.length !== 18)
      throw Error("Expected the official sample.");
    for (const id of [
      "OI-009",
      "OI-007",
      "OI-024",
      "OI-001",
      "OI-005",
      "OI-011",
    ]) {
      const row = book.items.find((r) => r["Item ID"] === id)!;
      const key = JSON.stringify([row["Owed by"], row.Organisation]);
      const d = initial(book, key, row["Requested by"]);
      const c = context(book, key, d.sender);
      const res = await generate(c, d, "");
      const result = await res.json();
      console.log(
        JSON.stringify({
          id,
          status: res.status,
          result,
          stage: c.stage,
          sender: c.sender,
          cc: c.cc,
          items: c.items.map((r) => r["Item ID"]),
          issues: res.ok ? checks(c, { ...d, ...result }) : null,
          approvable: res.ok && eligible(c, { ...d, ...result }),
        }),
      );
      if (res.status === 502 || res.status === 400) break;
      if (id !== "OI-011") await new Promise((r) => setTimeout(r, 14500));
    }
  },
  310000,
);
