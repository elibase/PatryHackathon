import { expect, test } from "vitest";
import { applyChange, current } from "./changes";
import type { Book } from "./workbook";
import { inspect } from "./register";

function example(): Book {
  const item = {
    _row: "2",
    "Item ID": "Test",
    Item: "Drawing",
    "Date requested": "2026-12-01",
    "Date due": "2026-12-04",
    "Reminders sent": "2",
    "Last reminder": "2026-12-10",
    "Requested by": "Manager",
    "Owed by": "Consultant",
    Organisation: "Example",
    Email: "user@example.org",
    Priority: "Medium",
    Project: "Example",
    Status: "Open",
  };
  return {
    id: "original",
    name: "test.xlsx",
    contacts: [
      {
        Name: "Consultant",
        Organisation: item.Organisation,
        Email: item.Email,
      },
    ],
    settings: [
      { Setting: "Today", Value: "2026-12-29" },
      { Setting: "Days between reminders", Value: "7" },
      { Setting: "Reminders before escalation", Value: "2" },
    ],
    items: [item],
  };
}
test("receipt updates overdue, Undo restores exact data and rotates version", () => {
  const input = example();
  const changed = applyChange(input, {
    kind: "received",
    row: "2",
    value: "2026-12-29",
  });
  expect(inspect(changed).overdue).toHaveLength(0);
  expect(changed.items[0]["Date received"]).toBe("2026-12-29");
  expect(current(changed)).not.toHaveProperty("previous");
  const restored = applyChange(changed, { kind: "undo" });
  expect(restored.items).toEqual(input.items);
  expect(restored.id).not.toBe(input.id);
  expect(inspect(restored).overdue).toHaveLength(1);
});
test("changes validate dates and keep only the last undo snapshot", () => {
  const input = example();
  expect(() =>
    applyChange(input, { kind: "due", row: "2", value: "2026-11-30" }),
  ).toThrow();
  expect(() =>
    applyChange(input, { kind: "received", row: "2", value: "2027-01-03" }),
  ).toThrow();
  const changed = applyChange(input, {
    kind: "priority",
    row: "2",
    value: "High",
  });
  const moved = applyChange(changed, {
    kind: "due",
    row: "2",
    value: "2027-01-01",
  });
  expect(moved.previous).not.toHaveProperty("previous");
  expect(inspect(moved).overdue).toHaveLength(0);
  expect(applyChange(moved, { kind: "undo" }).items[0].Priority).toBe("High");
});
test("contact resolution clears a hold without modifying the original", () => {
  const input = example();
  const edited = applyChange(input, {
    kind: "escalation",
    row: "2",
    name: "Example lead",
    value: "lead@example.org",
  });
  expect(inspect(edited).issues.size).toBe(0);
  expect(inspect(input).issues.size).toBe(1);
});
