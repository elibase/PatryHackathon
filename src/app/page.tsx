"use client";

import { useRef, useState, useEffect } from "react";
import { FileSpreadsheet, Moon, Sun } from "lucide-react";
import { checkSelection } from "./file-selection";

import type { Book } from "@/lib/workbook";
import { inspect } from "@/lib/register";
import Register from "./register";

export default function Home() {
  const [session, setSession] = useState(0);
  const picker = useRef<HTMLInputElement>(null);
  const [dark, setDark] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState("");

  const [book, setBook] = useState<Book | null>(null);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/workbook", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw Error();
        setBook((await res.json()).book);
      })
      .catch(() => setFailed(true))
      .finally(() => setBusy(false));
  }, []);

  async function select(files: FileList) {
    const problem = checkSelection(files);
    if (problem) return setMessage(problem);
    const file = files[0];
    if (file.size > 10 * 1024 * 1024)
      return setMessage("Choose a workbook under 10 MB.");
    setBusy(true);
    setMessage("");
    const form = new FormData();
    form.set("file", file);
    async function upload(): Promise<Book> {
      const res = await fetch("/api/workbook", {
        method: "POST",
        headers: { "x-relay": "import" },
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error);
      return data.book;
    }
    try {
      if (book) {
        form.set("preview", "1");
        const preview = await upload();
        const { projects, issues } = inspect(preview);
        if (
          !confirm(
            `Replace ${book.name} with ${preview.name}?\n\n${preview.items.length} items, ${projects} projects, ${preview.contacts.length} contacts, ${issues.size} flagged rows.\n\nThis clears the current workbook, edits and drafts.`,
          )
        )
          return;
        form.delete("preview");
        form.set("replace", book.id);
      }
      const imported = await upload();
      setBook(imported);
      setSession((n) => n + 1);
      setMessage(
        `Imported ${imported.items.length} items across ${inspect(imported).projects} projects and ${imported.contacts.length} contacts.`,
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Import failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const themeSwitch = (
    <button
      aria-label="Dark mode"
      aria-pressed={dark}
      onClick={() => setDark(!dark)}
      className="theme-switch flex items-center gap-2 rounded-full border border-(--line) bg-(--surface) p-1"
    >
      {[Sun, Moon].map((Icon, index) => (
        <Icon
          key={index}
          size={32}
          className={`rounded-full p-1.5 ${
            index === Number(dark)
              ? "bg-(--accent) text-(--button-text)"
              : "text-(--muted)"
          }`}
        />
      ))}
    </button>
  );
  return (
    <div
      className={book ? "workspace loaded min-h-dvh" : "workspace min-h-dvh"}
      data-dark={dark}
    >
      <header className="flex items-center justify-between px-6 py-5 sm:px-10">
        <span className="mr-auto flex items-center gap-2 text-3xl font-bold tracking-tight">
          <span aria-hidden="true" className="relay-mark" />
          Relay
        </span>
        {book && (
          <button
            disabled={busy}
            onClick={() => picker.current?.click()}
            className="mr-5 font-medium text-(--accent)"
          >
            Replace workbook
          </button>
        )}
        {themeSwitch}
      </header>
      <input
        ref={picker}
        type="file"
        hidden
        accept=".xlsx"
        onChange={(event) => {
          const input = event.currentTarget;
          if (input.files?.length) select(input.files);
          input.value = "";
        }}
      />
      {failed ? (
        <p className="p-10">
          Could not load the saved workbook. Reload to retry.
        </p>
      ) : busy && !book ? (
        <p role="status" className="p-10 text-center">
          Reading workbook…
        </p>
      ) : book ? (
        <Register
          key={session}
          themeSwitch={themeSwitch}
          book={book}
          onBook={(b) => {
            setBook(b);
            setMessage("");
          }}
          message={busy ? "Checking workbook…" : message}
        />
      ) : (
        <main className="mx-auto max-w-2xl px-6 pt-[clamp(2rem,12vh,9rem)]">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Import your Excel register
          </h1>
          <p className="mt-3 text-lg text-(--muted)">
            Find overdue items and prepare reminders for review.
          </p>

          <button
            type="button"
            onClick={() => picker.current?.click()}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              select(event.dataTransfer.files);
            }}
            data-drag={dragging}
            className="drop mt-8 flex w-full flex-col items-center gap-5 rounded-xl border-2 border-dashed border-(--line) bg-(--surface) py-14 transition-colors [&>*]:pointer-events-none"
          >
            <FileSpreadsheet
              size={52}
              strokeWidth={1.5}
              className="text-(--accent)"
            />
            <span className="text-xl font-semibold">Drop a file</span>
            <span className="rounded-lg bg-(--accent) px-6 py-3 font-semibold text-(--button-text)">
              Choose file
            </span>
          </button>
          <p className="mt-4 text-sm text-(--muted)">
            Excel (.xlsx) with Register, Contacts and Settings sheets
          </p>
          <p role="status" className="mt-4 break-words pb-8">
            {message}
          </p>
        </main>
      )}
    </div>
  );
}
