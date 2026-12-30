import { refresh } from "./drafts";
import type { Book } from "./workbook";
import { inspect } from "./register";

export type Change =
  | {
      kind: "priority" | "due" | "status" | "received" | "email";
      row: string;
      value: string;
    }
  | { kind: "escalation"; row: string; value: string; name: string }
  | { kind: "undo" };

export type SavedBook = Book & { previous?: Book };
export function current(saved: SavedBook): Book {
  const copy = { ...saved };
  delete copy.previous;
  return copy;
}

function date(s: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s).toJSON()?.startsWith(s);
}

export function applyChange(saved: SavedBook, change: Change): SavedBook {
  const before = current(saved);
  if (change.kind === "undo") {
    if (!saved.previous) throw Error("Nothing to undo.");
    return refresh({ ...saved.previous, drafts:saved.drafts, id: crypto.randomUUID() });
  }
  const book = structuredClone(before);
  const row = book.items.find((r) => r._row === change.row);
  if (!row || typeof change.value !== "string") throw Error("Invalid edit.");
  const v = change.value.trim();
  const { today, contacts } = inspect(book);
  switch (change.kind) {
    case "priority":
      if (!["High", "Medium", "Low"].includes(v))
        throw Error("Invalid priority.");
      row.Priority = v;
      break;
    case "status":
      if (!["Open", "Cancelled"].includes(v))
        throw Error("Choose a receipt date for received items.");
      row.Status = v;
      row["Date received"] = "";
      break;
    case "received":
      if (
        row.Status !== "Open" ||
        !date(v) ||
        v > today ||
        v < row["Date requested"]
      )
        throw Error(
          "Choose a receipt date between the request and workbook dates.",
        );
      row.Status = "Received";
      row["Date received"] = v;
      break;
    case "due":
      if (!date(v) || v < row["Date requested"])
        throw Error("The due date must be on or after the request date.");
      row["Date due"] = v;
      break;
    case "email":
    case "escalation": {
      const contact = contacts.get(row);
      if (!contact) throw Error("Check the contact in the source workbook.");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))
        throw Error("Enter a valid email address.");
      if (change.kind === "email") {
        contact.Email = v;
        for (const item of book.items)
          if (contacts.get(item) === contact) item.Email = v;
      } else {
        if (change.kind !== "escalation" || !change.name?.trim())
          throw Error("Enter a contact name.");
        contact["Escalation contact"] = change.name.trim();
        contact["Escalation email"] = v;
      }
      break;
    }
    default:
      throw Error("Unsupported edit.");
  }
  return { ...refresh(book), id: crypto.randomUUID(), previous: before };
}
