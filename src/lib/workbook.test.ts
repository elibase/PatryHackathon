import {test,expect} from "vitest";
import {readFileSync,mkdtempSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import ExcelJS from "exceljs";
import {parseWorkbook} from "./workbook";
import {inspect} from "./register";
import {storage} from "./storage";

test("rejects unreadable data",async()=>{
  await expect(parseWorkbook(new ArrayBuffer(1),"invalid.xlsx")).rejects.toThrow("Cannot read");
});

test.skipIf(!process.env.RELAY_SAMPLE)("official workbook and replacement",async()=>{
  const bytes=Uint8Array.from(readFileSync(process.env.RELAY_SAMPLE!)).buffer;
  const book=await parseWorkbook(bytes,"sample.xlsx");
  expect(book.items).toHaveLength(42);
  expect(book.contacts).toHaveLength(18);
  const {today,projects,overdue,issues}=inspect(book);
  expect(today).toBe("2026-12-29");
  expect(projects).toBe(5);
  expect(overdue).toHaveLength(24);
  expect(issues.get(book.items[31])).toContain("Due before requested");
  const path=join(mkdtempSync(join(tmpdir(),"relay-")),"test.sqlite");
  let db=storage(path);
  expect(db.replace(book,null)).toBe(true);
  db.close();
  db=storage(path);
  expect(db.read()).toEqual(book);
  const wb=new ExcelJS.Workbook();
  await wb.xlsx.load(bytes);
  wb.removeWorksheet(wb.getWorksheet("Contacts")!.id);
  await expect(parseWorkbook(await wb.xlsx.writeBuffer(),"bad.xlsx")).rejects.toThrow("Missing sheet: Contacts");
  const second=await parseWorkbook(bytes,"second.xlsx");
  expect(db.replace(second,null)).toBe(false);
  expect(db.read()).toEqual(book);
  expect(db.replace(second,book.id)).toBe(true);
  expect(db.read()).toEqual(second);
  db.close();
});