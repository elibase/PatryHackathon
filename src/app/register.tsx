import { useState } from "react";
import { Search, X } from "lucide-react";
import type { Book, Row } from "@/lib/workbook";
import { inspect } from "@/lib/register";

export default function Register({book,message}:{book:Book;message:string}){
  const {today,issues,overdue}=inspect(book);
  const views={"Overdue":overdue,"All items":book.items,"Issues":[...issues.keys()]};
  const [tab,setTab]=useState<keyof typeof views>("Overdue");
  const [selected,setSelected]=useState<Row|null>(null);
  const [query,setQuery]=useState("");
  const rows=views[tab].filter(row=>Object.values(row).join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const columns=["Item","Project","Owed by","Date due",tab==="Issues"?"Issue":"Status"];
  return <main className="mx-auto max-w-7xl px-6 py-6 sm:px-10">
    <h1 className="text-4xl font-semibold tracking-tight">Outstanding items</h1>
    <p className="mt-2 break-words text-(--muted)">{book.name} &middot; As of {today}</p>
    {message && <p role="status" className="mt-4 rounded-md border border-(--line) bg-(--surface) p-3">{message}</p>}
    <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-(--line)">
      {Object.entries(views).map(([label,list])=><button key={label} aria-pressed={label===tab}
        onClick={()=>setTab(label as keyof typeof views)}
        className="border-b-2 border-transparent py-3 font-medium text-(--muted) aria-pressed:border-(--accent) aria-pressed:text-(--accent)">
        {label} <span className="ml-1 text-sm">{list.length}</span></button>)}
      <label className="my-2 flex items-center gap-2 text-(--muted) sm:ml-auto">
        <Search size={16}/><input type="search" className="w-44" placeholder="Search items" aria-label="Search items" value={query} onChange={e=>setQuery(e.target.value)}/>
      </label>
    </div>
    <div className="overflow-x-auto">
      <table className="w-full min-w-3xl text-left text-sm">
        <thead><tr>{columns.map(c=><th key={c} className="py-4 pr-4 font-medium text-(--muted)">{c}</th>)}</tr></thead>
        <tbody>{rows.map(row=><tr key={row._row} className="border-t border-(--line) hover:bg-(--surface)">
          <td className="max-w-sm py-3 pr-5"><button className="text-left font-medium hover:text-(--accent) hover:underline" onClick={()=>setSelected(row)}>
            {row.Item||"Untitled item"}<span className="block text-xs text-(--muted)">{row["Item ID"]}</span></button></td>
          {columns.slice(1).map(c=><td key={c} className="py-3 pr-4">{c==="Issue"? issues.get(row)?.join(", ") : row[c] || "—"}</td>)}
        </tr>)}</tbody>
      </table>
      {!rows.length && <p className="py-10 text-center text-(--muted)">No matching items</p>}
    </div>
    {selected && <dialog ref={el=>{if(el && !el.open) el.showModal();}} onClose={()=>setSelected(null)}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-lg bg-(--surface) p-7 text-(--ink) backdrop:bg-black/30">
      <button aria-label="Close details" className="float-right p-2" onClick={e=>e.currentTarget.closest("dialog")?.close()}><X/></button>
      <p className="text-(--muted)">Register · Row {selected._row}</p>
      <h2 className="mt-2 text-xl font-semibold">{selected.Item}</h2>
      <dl className="mt-6">{Object.entries(selected).filter(([field])=>field!=="_row").map(([field,value])=>
        <div key={field} className="grid grid-cols-[35%_1fr] gap-3 border-t border-(--line) py-3 text-sm">
          <dt className="text-(--muted)">{field}</dt><dd className="break-words">{value||"—"}</dd></div>)}</dl>
    </dialog>}
  </main>;
}