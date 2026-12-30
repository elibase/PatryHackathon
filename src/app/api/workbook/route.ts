import { applyChange, current } from "@/lib/changes";
import { parseWorkbook, InvalidWorkbook } from "@/lib/workbook";
import { storage } from "@/lib/storage";

export function GET() {
  const db = storage();
  try {
    const saved = db.read();
    return Response.json({ book: saved ? current(saved) : null });
  } finally {
    db.close();
  }
}

export async function POST(request: Request) {
  const error = (message: string, status = 400) =>
    Response.json({ error: message }, { status });
  if (request.headers.get("x-relay") !== "import")
    return error("Invalid request", 403);
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File) || !/\.xlsx$/i.test(file.name))
    return error("Choose an .xlsx workbook.");
  if (file.size > 10 * 1024 * 1024)
    return error("Choose a workbook under 10 MB.");
  try {
    const book = await parseWorkbook(await file.arrayBuffer(), file.name);
    if (form.has("preview")) return Response.json({ book });
    const db = storage();
    try {
      if (!db.replace(book, form.get("replace")?.toString() ?? null))
        return error(
          "The active workbook changed. Reload before replacing it.",
          409,
        );
      return Response.json({ book });
    } finally {
      db.close();
    }
  } catch (e) {
    if (e instanceof InvalidWorkbook) return error(e.message);
    return error(
      "Could not save this workbook. Check local storage and retry.",
      500,
    );
  }
}
export async function PATCH(request: Request) {
  if (request.headers.get("x-relay") !== "edit")
    return Response.json({ error: "Invalid request" }, { status: 403 });
  const db = storage();
  try {
    const { id, change } = await request.json();
    const saved = db.read();
    const conflict = () =>
      Response.json(
        {
          error:
            "Workbook changed in another tab. Reload to see the latest version.",
        },
        { status: 409 },
      );
    if (!saved || id !== saved.id) return conflict();
    let updated;
    try {
      updated = applyChange(saved, change);
    } catch (e) {
      return Response.json(
        { error: e instanceof Error ? e.message : "Invalid edit" },
        { status: 400 },
      );
    }
    if (!db.replace(updated, id)) return conflict();
    return Response.json({ book: current(updated) });
  } finally {
    db.close();
  }
}
