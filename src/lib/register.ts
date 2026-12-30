import type { Book, Row } from "./workbook";

export function inspect(book:Book) {
  const today=book.settings.find(s=>s.Setting==="Today")!.Value;
  const projects=new Set(book.items.map(r=>r.Project).filter(Boolean)).size;
  const issues=new Map<Row,string[]>();
  const overdue:Row[]=[];
  const ids=new Set<string>();
  const duplicates=new Set<string>();
  for(const row of book.items){
    if(ids.has(row["Item ID"])) duplicates.add(row["Item ID"]);
    ids.add(row["Item ID"]);
  }
  for(const row of book.items){
    const warnings:string[]=[];
    const due=row["Date due"];
    const open=row.Status.toLowerCase()==="open";
    if(!row["Item ID"] || duplicates.has(row["Item ID"])) warnings.push("Missing or duplicate ID");
    if(!row.Item || !row.Project || !row.Status) warnings.push("Incomplete record");
    if(open){
      if(!due) warnings.push("Missing due date");
      else if(!/^\d{4}-\d{2}-\d{2}$/.test(due) || !new Date(due).toJSON()?.startsWith(due)) warnings.push("Invalid due date");
      else {
        if(due<today) overdue.push(row);
        if(row["Date requested"]>due) warnings.push("Due before requested");
      }
      const contact=book.contacts.find(c=>c.Name===row["Owed by"] && c.Organisation===row.Organisation);
      if(!contact) warnings.push("Unknown contact");
      if(!row.Email || !contact?.Email) warnings.push("Missing email");
      else if(row.Email!==contact.Email) warnings.push("Email mismatch");
      const limit=book.settings.find(s=>s.Setting==="Reminders before escalation")!.Value;
      if(Number(row["Reminders sent"])>=Number(limit) && !contact?.["Escalation email"]) warnings.push("Missing escalation contact");
    }
    if(warnings.length) issues.set(row,warnings);
  }
  return {today,projects,issues,overdue};
}