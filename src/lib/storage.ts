import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { sqliteTable,integer,text } from "drizzle-orm/sqlite-core";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { Book } from "./workbook";

const active=sqliteTable("active_workbook", {
  slot:integer("slot").primaryKey(),
  book:text("book",{mode:"json"}).$type<Book>().notNull()
});

export function storage(path=process.env.RELAY_DB || "data/relay.sqlite"){
  mkdirSync(dirname(path),{recursive:true});
  const conn=new Database(path);
  conn.exec("CREATE TABLE IF NOT EXISTS active_workbook (slot INTEGER PRIMARY KEY CHECK(slot=1), book TEXT NOT NULL)");
  const db=drizzle(conn);
  const read=()=>db.select().from(active).get()?.book ?? null;
  return {read, close:()=>conn.close(), replace:(book:Book,expected:string|null)=>
    db.transaction(tx=>{
      if((read()?.id ?? null)!==expected) return false;
      tx.insert(active).values({slot:1,book}).onConflictDoUpdate({target:active.slot,set:{book}}).run();
      return true;
    },{behavior:"immediate"})
  };
}