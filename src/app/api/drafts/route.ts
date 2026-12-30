import { generate } from "@/lib/generate";
import { storage } from "@/lib/storage";
import { current } from "@/lib/changes";
import { checks, context, eligible, validate } from "@/lib/drafts";
const error = (error: string, status = 400) =>
  Response.json({ error }, { status });
export async function POST(req: Request) {
  if (req.headers.get("x-relay") !== "draft")
    return error("Invalid request", 403);
  const db = storage();
  try {
    const {
      id,
      action,
      draft,
      keys,
      instructions = "",
      confirmed = false,
    } = await req.json();
    const book = db.read();
    const conflict = () =>
      error("Workbook changed. Reload to see the latest version.", 409);
    if (!book || book.id !== id) return conflict();
    const drafts = book.drafts ?? [];
    if (action === "save" || action === "generate") {
      const d = validate(book, draft);
      if (drafts.find((x) => x.key === d.key)?.approved)
        return error("Edit the approved draft first.");
      if (action === "generate")
        return generate(context(book, d.key, d.sender), d, instructions);
      book.drafts = [d, ...drafts.filter((x) => x.key !== d.key)];
    } else {
      if (!Array.isArray(keys) || !keys.length)
        return error("Select drafts first.");
      if (action === "delete")
        book.drafts = drafts.filter((d) => !keys.includes(d.key));
      else if (action === "approve") {
        const selected = drafts.filter((d) => keys.includes(d.key));
        if (!selected.length) return error("Select drafts first.");
        if (
          confirmed !== true &&
          (selected.length > 1 ||
            selected.some((d) =>
              checks(context(book, d.key, d.sender), d).some((x) => x.warning),
            ))
        )
          return error("Confirm approval first.");
        book.drafts = drafts.map((d) =>
          keys.includes(d.key) && eligible(context(book, d.key, d.sender), d)
            ? { ...d, approved: true }
            : d,
        );
      } else if (action === "edit" && keys.length === 1)
        book.drafts = drafts.map((d) =>
          keys.includes(d.key) ? { ...d, approved: false } : d,
        );
      else return error("Invalid action");
    }
    book.id = crypto.randomUUID();
    if (!db.replace(book, id)) return conflict();
    return Response.json({ book: current(book) });
  } catch (e) {
    return error(e instanceof Error ? e.message : "Invalid request");
  } finally {
    db.close();
  }
}
