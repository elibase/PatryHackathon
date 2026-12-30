import ExcelJS from "exceljs";

export type Row = Record<string,string>;
export type Book = { drafts?:import("./drafts").Draft[]; id:string; name:string; items:Row[]; contacts:Row[]; settings:Row[] };
export class InvalidWorkbook extends Error {}

const columns = {
  Register: "Item ID|Project|Item|Type|Owed by|Organisation|Party type|Email|Requested by|Date requested|Date due|Status|Date received|Reminders sent|Last reminder|Priority|Blocking|Notes",
  Contacts: "Name|Organisation|Party type|Email|Escalation contact|Escalation email",
  Settings: "Setting|Value|What it means"
};

export async function parseWorkbook(bytes:ArrayBuffer, name:string):Promise<Book> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(bytes);
  } catch {
    throw new InvalidWorkbook("Cannot read this file. Choose a valid, unlocked .xlsx workbook.");
  }
  function read(key:keyof typeof columns) {
    const sheet = workbook.getWorksheet(key);
    if (!sheet) throw new InvalidWorkbook("Missing sheet: " + key);
    const headers = new Map<string,number>();
    sheet.getRow(1).eachCell((cell, index) => headers.set(cell.text.trim(),index));
    const fields = columns[key].split("|");
    const missing = fields.filter(field=>!headers.has(field));
    if (missing.length) throw new InvalidWorkbook(key + " is missing columns: " + missing.join(", "));
    const rows:Row[] = [];
    sheet.eachRow((row, index)=>{
      if (index===1) return;
      const values:Row = {};
      for (const field of fields) {
        const cell = row.getCell(headers.get(field)!);
        const value = cell.result ?? cell.value;
        values[field] = value instanceof Date ? value.toISOString().slice(0,10) : cell.text.trim();
      }
      if (Object.values(values).some(Boolean)) rows.push({...values, _row:String(index)});
    });
    if (!rows.length) throw new InvalidWorkbook(key + " has no data rows.");
    return rows;
  }
  const items=read("Register"), contacts=read("Contacts"), settings=read("Settings");
  for (const key of ["Today","Days between reminders","Reminders before escalation"]) {
    const matches=settings.filter(row=>row.Setting===key);
    const value=matches[0]?.Value;
    const valid=key==="Today" ? /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(value).toJSON()?.startsWith(value)
      : /^\d+$/.test(value);
    if(matches.length!==1 || !valid) throw new InvalidWorkbook("Check the Settings value for " + key);
  }
  return {id:crypto.randomUUID(),name,items,contacts,settings};
}