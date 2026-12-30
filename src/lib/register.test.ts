import { beforeAll, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { parseWorkbook, type Book } from "./workbook";
import { inspect } from "./register";

let original:Book;
const sample=test.skipIf(!process.env.RELAY_SAMPLE);
beforeAll(async()=>{
  if(process.env.RELAY_SAMPLE) original=await parseWorkbook(Uint8Array.from(readFileSync(process.env.RELAY_SAMPLE)).buffer,"sample.xlsx");
});
function fixture(){
  const book=structuredClone(original);
  const row=(id:string)=>book.items.find(r=>r["Item ID"]===id)!;
  const setting=(key:string)=>book.settings.find(s=>s.Setting===key)!;
  return {book,row,setting};
}

sample("overdue totals, stage order and both groupings",()=>{
  const {book,row}=fixture();
  const a=inspect(book);
  const stages=a.overdue.map(r=>a.timings.get(r)!.stage);
  expect(stages).toEqual([...Array(4).fill("Escalation"),...Array(7).fill("Firm"),...Array(9).fill("Friendly"),...Array(4).fill("Waiting")]);
  expect(a.issues.get(row("OI-020"))).toContain("Missing due date");
  expect(a.group("Project")).toHaveLength(5);
  for(const by of ["Person","Project"] as const){
    const rows=a.group(by).flatMap(g=>g.rows);
    expect(rows).toHaveLength(24);
    expect(new Set(rows)).toEqual(new Set(a.overdue));
  }
  for(const id of ["OI-008","OI-010","OI-014","OI-020","OI-023"]) expect(a.timings.has(row(id))).toBe(false);
});

sample("one cross-project escalation with explicit sender selection",()=>{
  const {book,row}=fixture();
  const a=inspect(book);
  const first=row("OI-001");
  expect(a.timings.get(first)?.daysLate).toBe(22);
  expect(a.plan(first).items).toHaveLength(4);
  expect(a.plan(first).ready).toBe(false);
  expect(a.plan(first,"unknown").ready).toBe(false);
  expect(a.plan(row("OI-003"),"Dana Kessler")).toMatchObject({ready:true,stage:"Escalation",cc:"renee.okafor@corvane.example"});
  expect(a.plan(first,"Reid Calloway").ready).toBe(true);
});

sample("cooldowns exclude waiting items even when another item escalates",()=>{
  const {book,row,setting}=fixture();
  const a=inspect(book);
  expect(a.plan(row("OI-005")).items).toEqual([row("OI-005")]);
  expect(a.timings.get(row("OI-006"))?.next).toBe("2027-01-03");
  expect(a.timings.get(row("OI-021"))?.stage).toBe("Firm");
  expect(a.timings.get(row("OI-027"))?.stage).toBe("Waiting");
  setting("Days between reminders").Value="10";
  expect(inspect(book).timings.get(row("OI-021"))?.stage).toBe("Waiting");
});

sample("escalation threshold and workbook date are configurable",()=>{
  const {book,row,setting}=fixture();
  setting("Reminders before escalation").Value="3";
  setting("Today").Value="2026-12-30";
  const a=inspect(book);
  expect(a.timings.get(row("OI-001"))?.stage).toBe("Firm");
  expect(a.timings.get(row("OI-005"))?.stage).toBe("Escalation");
  expect(a.timings.get(row("OI-008"))?.stage).toBe("Friendly");
});

sample("data holds apply to the whole recipient and clear after correction",()=>{
  const {book,row}=fixture();
  const a=inspect(book);
  for(const id of ["OI-012","OI-019","OI-029","OI-031"]) expect(a.plan(row(id)).ready).toBe(false);
  expect(a.plan(row("OI-012")).blockers).toContain("Missing escalation contact");
  row("OI-032")["Date due"]="2026-12-20";
  expect(inspect(book).plan(row("OI-031")).ready).toBe(true);
});

sample("incomplete reminder history does not become an eligible message",()=>{
  const {book,row}=fixture();
  const item=row("OI-021");
  item["Last reminder"]="";
  const a=inspect(book);
  expect(a.timings.get(item)?.stage).toBe("Check data");
  expect(a.plan(item).items).toHaveLength(0);
});