import { DayPicker } from "react-day-picker";
import * as Select from "@radix-ui/react-select";
import * as Pop from "@radix-ui/react-popover";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Check,
  ChevronDown,
  CalendarDays,
  TriangleAlert,
  PanelRight,
  Square,
  Maximize2,
  X,
  ChevronRight,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import type { Book, Row } from "@/lib/workbook";
import type { Change } from "@/lib/changes";
import { inspect, type Stage } from "@/lib/register";

export type Analysis = ReturnType<typeof inspect>;
export type Save = (change: Change) => Promise<boolean>;
export const priorities = ["High", "Medium", "Low"];
export function dateText(value: string, year = false) {
  if (!value || isNaN(Date.parse(value))) return value || "Set date";
  return new Date(value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: year ? "numeric" : undefined,
    timeZone: "UTC",
  });
}
export function Badge({ stage }: { stage: Stage | "Received" }) {
  return (
    <span className="stage" data-stage={stage}>
      {stage}
    </span>
  );
}

export function Pick({
  label,
  value,
  options,
  onPick,
  children,
  plain = false,
}: {
  label: string;
  value: string;
  options: string[];
  onPick: (s: string) => void;
  children?: ReactNode;
  plain?: boolean;
}) {
  // The register can contain dozens of closed editors. Mount Radix only on first use.
  const [activated, activate] = useState(false);
  if (!activated) {
    return (
      <button
        type="button"
        aria-expanded={false}
        aria-haspopup="listbox"
        aria-label={label}
        className={plain ? "pick plain" : "pick"}
        onClick={() => activate(true)}
        onKeyDown={(event) => {
          if (["ArrowDown", "ArrowUp"].includes(event.key)) {
            event.preventDefault();
            activate(true);
          }
        }}
      >
        {children || value}
        <span>
          <ChevronDown size={15} />
        </span>
      </button>
    );
  }
  return (
    <Select.Root defaultOpen value={value} onValueChange={onPick}>
      <Select.Trigger
        aria-label={label}
        className={plain ? "pick plain" : "pick"}
      >
        {children || value}
        <Select.Icon>
          <ChevronDown size={15} />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          className="relay-menu"
          position="popper"
          sideOffset={5}
          collisionPadding={10}
        >
          <Select.Viewport>
            {options.map((v) => (
              <Select.Item key={v} value={v} className="option">
                <Select.ItemText>{v}</Select.ItemText>
                <Select.ItemIndicator>
                  <Check size={15} />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
export function Popup({
  button,
  children,
  align = "end",
}: {
  button: ReactNode;
  children: ReactNode;
  align?: "start" | "end";
}) {
  return (
    <Pop.Root>
      <Pop.Trigger asChild>{button}</Pop.Trigger>
      <Pop.Portal>
        <Pop.Content
          className="relay-menu popup"
          align={align}
          sideOffset={7}
          collisionPadding={12}
        >
          {children}
        </Pop.Content>
      </Pop.Portal>
    </Pop.Root>
  );
}
type Fields = { r: Row; save: Save };
export function Priority({ r, save }: Fields) {
  const p = r.Priority;
  return (
    <Pick
      plain
      label={"Priority " + r["Item ID"]}
      value={p}
      options={priorities}
      onPick={(value) => save({ kind: "priority", row: r._row, value })}
    >
      <span className="signal" data-level={p}>
        {[0, 1, 2].map((i) => (
          <i
            key={i}
            style={{
              height: 6 + i * 5,
              opacity: i < 3 - priorities.indexOf(p) ? 1 : 0.18,
            }}
          />
        ))}
        <b>{p || "Set priority"}</b>
      </span>
    </Pick>
  );
}
function localDay(iso: string) {
  const parsed = new Date(iso + "T12:00:00");
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}
function CalendarField({
  label,
  value,
  today,
  min,
  max,
  boxed = false,
  onPick,
}: {
  label: string;
  value: string;
  today: string;
  min: string;
  max?: string;
  boxed?: boolean;
  onPick: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  function choose(day: string) {
    setOpen(false);
    if (day !== value) onPick(day);
  }
  const earliest = localDay(min),
    latest = max ? localDay(max) : undefined;
  const selected = localDay(value),
    reference = localDay(today);
  return (
    <Pop.Root open={open} onOpenChange={setOpen}>
      <Pop.Trigger asChild>
        <button
          type="button"
          className={"date-field " + (boxed ? "boxed" : "inline-date")}
          aria-label={label}
          title={"Change " + label.toLowerCase()}
        >
          <CalendarDays size={15} />
          {dateText(value, true)}
        </button>
      </Pop.Trigger>
      <Pop.Portal>
        <Pop.Content
          className="relay-menu relay-calendar"
          align="start"
          sideOffset={5}
          collisionPadding={10}
          aria-label={label}
        >
          <DayPicker
            mode="single"
            autoFocus
            today={reference}
            selected={selected}
            defaultMonth={selected || reference}
            disabled={(d) =>
              Boolean((earliest && d < earliest) || (latest && d > latest))
            }
            onSelect={(d) => {
              if (d)
                choose(
                  [
                    d.getFullYear(),
                    String(d.getMonth() + 1).padStart(2, "0"),
                    String(d.getDate()).padStart(2, "0"),
                  ].join("-"),
                );
            }}
          />
          <button
            type="button"
            className="workbook-day"
            disabled={today < min || Boolean(max && today > max)}
            onClick={() => choose(today)}
          >
            Workbook date · {dateText(today, true)}
          </button>
        </Pop.Content>
      </Pop.Portal>
    </Pop.Root>
  );
}
export function Due({
  r,
  save,
  today,
  long = false,
}: Fields & { today: string; long?: boolean }) {
  return (
    <CalendarField
      label={"Due date " + r["Item ID"]}
      value={r["Date due"]}
      min={r["Date requested"]}
      today={today}
      boxed={long}
      onPick={(value) => save({ kind: "due", row: r._row, value })}
    />
  );
}
export function Status({ r, save, receive }: Fields & { receive: () => void }) {
  return (
    <Pick
      label={"Status " + r["Item ID"]}
      value={r.Status}
      options={
        r.Status === "Open"
          ? ["Open", "Received", "Cancelled"]
          : [r.Status, "Open"].filter((s, i, a) => s && a.indexOf(s) === i)
      }
      onPick={(value) =>
        value === "Received"
          ? receive()
          : save({ kind: "status", row: r._row, value })
      }
    />
  );
}

export async function patchWorkbook(
  id: string,
  change: Change,
): Promise<{ book: Book }> {
  const res = await fetch("/api/workbook", {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "x-relay": "edit" },
    body: JSON.stringify({ id, change }),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error);
  return data;
}
export function ContactForm({
  r,
  contact,
  escalation,
  save,
}: {
  r: Row;
  contact: Row;
  escalation: boolean;
  save: Save;
}) {
  return (
    <form
      key={r._row}
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        const value = String(data.get("email"));
        const ok = await save(
          escalation
            ? {
                kind: "escalation",
                row: r._row,
                name: String(data.get("name")),
                value,
              }
            : { kind: "email", row: r._row, value },
        );
        if (ok) form.querySelector<HTMLButtonElement>("[data-close]")?.click();
      }}
    >
      <strong>
        {escalation ? "Add escalation contact" : "Correct contact email"}
      </strong>
      <p>Updates all items for {r["Owed by"]} in this working copy.</p>
      {escalation && (
        <label>
          Name
          <input
            required
            name="name"
            pattern=".*\S.*"
            defaultValue={contact["Escalation contact"]}
          />
        </label>
      )}
      <label>
        Email
        <input
          required
          type="email"
          pattern=".+@.+[.].+"
          name="email"
          defaultValue={contact[escalation ? "Escalation email" : "Email"]}
        />
      </label>
      <div className="actions">
        <Pop.Close data-close type="button">
          Cancel
        </Pop.Close>
        <button className="primary">Save contact</button>
      </div>
    </form>
  );
}

export function Warning({
  r,
  a,
  save,
  openItem,
}: {
  r: Row;
  a: Analysis;
  save: Save;
  openItem?: () => void;
}) {
  const errors = a.issues.get(r);
  if (!errors) return null;
  const escalation = errors.includes("Missing escalation contact");
  const contact = a.contacts.get(r);
  const email = errors.some((x) => x.toLowerCase().includes("email"));
  const needsDate = errors.some((x) =>
    ["Missing due date", "Invalid due date", "Due before requested"].includes(
      x,
    ),
  );
  return (
    <div className="warning">
      <TriangleAlert size={18} />
      <span>
        {errors
          .map((x) =>
            x === "Due before requested"
              ? "Due " +
                dateText(r["Date due"], true) +
                " before request on " +
                dateText(r["Date requested"], true)
              : x,
          )
          .join(" · ")}{" "}
        for {r["Owed by"]} · {r["Item ID"]}
      </span>
      {contact && (escalation || email) ? (
        <Popup button={<button className="secondary">Resolve</button>}>
          <ContactForm
            r={r}
            contact={contact}
            escalation={escalation}
            save={save}
          />
        </Popup>
      ) : openItem ? (
        <button className="secondary" onClick={openItem}>
          Resolve
        </button>
      ) : needsDate ? (
        <small>Update the due date below.</small>
      ) : (
        <small>Check the source workbook.</small>
      )}
    </div>
  );
}

export function Receipt({
  r,
  save,
  today,
  close,
}: Fields & { today: string; close: () => void }) {
  const [date, setDate] = useState(today);
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="veil receipt-veil" />
        <Dialog.Content className="receipt relay-menu">
          <Dialog.Title>Mark received</Dialog.Title>
          <Dialog.Description>
            {r["Item ID"]} · {r.Item}
          </Dialog.Description>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (await save({ kind: "received", row: r._row, value: date }))
                close();
            }}
          >
            <div className="receipt-date">
              Receipt date
              <CalendarField
                boxed
                label="Receipt date"
                today={today}
                min={r["Date requested"]}
                max={today}
                value={date}
                onPick={setDate}
              />
            </div>
            <div className="actions">
              <Dialog.Close type="button">Cancel</Dialog.Close>
              <button className="primary">Confirm receipt</button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const modes = {
  "Side peek": PanelRight,
  "Centre peek": Square,
  "Full screen": Maximize2,
};
export type Mode = keyof typeof modes;
export function Detail({
  emailAction,
  r,
  a,
  save,
  close,
  mode,
  switchMode,
  receive,
  notice,
  themeSwitch,
}: Fields & {
  emailAction: ReactNode;
  a: Analysis;
  close: () => void;
  mode: Mode;
  switchMode: (m: Mode) => void;
  receive: () => void;
  themeSwitch: ReactNode;
  notice: ReactNode;
}) {
  const t = a.timings.get(r),
    c = a.contacts.get(r);
  const section = (title: string, entries: Record<string, ReactNode>) => (
    <section>
      <h3>{title}</h3>
      <dl>
        {Object.entries(entries).map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v || "—"}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
  const full = mode === "Full screen";
  return (
    <Dialog.Root
      open
      modal={mode !== "Side peek"}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Dialog.Portal>
        {mode === "Centre peek" && <Dialog.Overlay className="veil" />}
        <Dialog.Content
          aria-describedby={undefined}
          className="record"
          data-mode={mode}
          onInteractOutside={(e) => {
            if (mode === "Side peek") e.preventDefault();
          }}
        >
          <header>
            <div className="crumb">
              {full && (
                <>
                  Relay <ChevronRight size={14} />
                </>
              )}
              <button onClick={close}>Outstanding items</button>
              <ChevronRight size={15} />
              <strong>{r["Item ID"]}</strong>
            </div>
            <div className="modes">
              {themeSwitch}
              {(Object.keys(modes) as Mode[]).map((m) => {
                const Icon = modes[m];
                return (
                  <button
                    key={m}
                    aria-label={m}
                    title={m}
                    aria-pressed={mode === m}
                    onClick={() => switchMode(m)}
                  >
                    <Icon size={18} />
                  </button>
                );
              })}
              <Dialog.Close aria-label="Close details">
                <X size={20} />
              </Dialog.Close>
            </div>
          </header>
          <div className="scroll">
            <div className="inner">
              <Dialog.Title>{r.Item}</Dialog.Title>
              <p>
                {r.Project} · {r.Type}
              </p>
              <div className="meta">
                {t ? <Badge stage={t.stage} /> : r.Status}
                <Priority r={r} save={save} />
              </div>
              <Warning r={r} a={a} save={save} />
              <div className="sections">
                <div>
                  {section("Overview", {
                    Status: <Status r={r} save={save} receive={receive} />,
                    "Date requested": r["Date requested"]
                      ? dateText(r["Date requested"], true)
                      : "—",
                    "Due date": <Due today={a.today} long r={r} save={save} />,
                    ...(t
                      ? { "Days late": <b className="late">{t.daysLate}</b> }
                      : {}),
                    ...(t?.next
                      ? { "Next eligible": dateText(t.next, true) }
                      : {}),
                    ...(r["Date received"]
                      ? { Received: dateText(r["Date received"], true) }
                      : {}),
                  })}
                  {section("Responsibility", {
                    "Owed by": r["Owed by"],
                    Organisation: r.Organisation,
                    "Requested by": r["Requested by"],
                  })}
                </div>
                <div>
                  {section("Follow-up", {
                    "Reminders sent": r["Reminders sent"],
                    "Last reminder": r["Last reminder"]
                      ? dateText(r["Last reminder"], true)
                      : "—",
                    "Escalation contact": c?.["Escalation contact"],
                  })}
                  <section>
                    <h3>Blocking</h3>
                    {r.Blocking || "—"}
                  </section>
                  <section>
                    <h3>Notes</h3>
                    {r.Notes || "—"}
                  </section>
                </div>
              </div>
              <details>
                <summary>Additional details</summary>
                {section("Source information", {
                  "Register row": r._row,

                  "Party type": r["Party type"],
                  Email: r.Email,
                  "Escalation email": c?.["Escalation email"],
                })}
              </details>
            </div>
          </div>
          <footer>
            {notice}
            {emailAction}
            {r.Status === "Open" && (
              <button className="primary" onClick={receive}>
                <Check size={17} />
                Mark received
              </button>
            )}
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
