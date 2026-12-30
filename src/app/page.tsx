"use client";

import { useRef, useState } from "react";
import { FileSpreadsheet, Moon, Sun } from "lucide-react";
import { checkSelection } from "./file-selection";

export default function Home() {
  const picker = useRef<HTMLInputElement>(null);
  const [dark, setDark] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState("");

  function select(files: FileList) {
    const error = checkSelection(files);
    setMessage(error || `${files[0].name} selected. Workbook processing is not available yet.`);
  }

  return (
    <div className="workspace min-h-dvh" data-dark={dark}>
      <header className="flex items-center justify-between px-6 py-5 sm:px-10">
        <span className="text-3xl font-bold tracking-tight">Relay</span>
        <button aria-label="Dark mode" aria-pressed={dark} onClick={() => setDark(!dark)}
          className="flex items-center gap-2 rounded-full border border-(--line) bg-(--surface) p-1">
          {[Sun, Moon].map((Icon, index) => (
            <Icon key={index} size={32} className={`rounded-full p-1.5 ${index === Number(dark)
              ? "bg-(--accent) text-(--button-text)" : "text-(--muted)"}`} />
          ))}
        </button>
      </header>
      <main className="mx-auto max-w-2xl px-6 pt-[clamp(2rem,12vh,9rem)]">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Import your Excel register</h1>
        <p className="mt-3 text-lg text-(--muted)">Find overdue items and prepare reminders for review.</p>
        <input ref={picker} type="file" hidden accept=".xlsx" onChange={event => {
          const input = event.currentTarget;
          if (input.files?.length) select(input.files);
          input.value = "";
        }} />
        <button type="button" onClick={() => picker.current?.click()}
          onDragOver={event => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={event => { event.preventDefault(); setDragging(false); select(event.dataTransfer.files); }}
          data-drag={dragging}
          className="drop mt-8 flex w-full flex-col items-center gap-5 rounded-xl border-2 border-dashed border-(--line) bg-(--surface) py-14 transition-colors [&>*]:pointer-events-none">
          <FileSpreadsheet size={52} strokeWidth={1.5} className="text-(--accent)" />
          <span className="text-xl font-semibold">Drop a file</span>
          <span className="rounded-lg bg-(--accent) px-6 py-3 font-semibold text-(--button-text)">Choose file</span>
        </button>
        <p className="mt-4 text-sm text-(--muted)">Excel (.xlsx) with Register, Contacts and Settings sheets</p>
        <p role="status" className="mt-4 break-words pb-8">{message}</p>
      </main>
    </div>
  );
}
