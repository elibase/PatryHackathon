import { referencesItem } from "@/lib/drafts";
import { Editor, Drafts, Compose } from "./mail";
import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import {
  ChevronRight,
  Mail,
  Search,
  SlidersHorizontal,
  ArrowUpDown,
  X,
  Check,
} from "lucide-react";
import type { Book, Row } from "@/lib/workbook";
import { inspect, order } from "@/lib/register";
import {
  Badge,
  patchWorkbook,
  Pick,
  Priority,
  Due,
  Status,
  Warning,
  Popup,
  Receipt,
  Detail,
  priorities,
  dateText,
  type Mode,
  type Save,
} from "./controls";

const sortOptions = [
  "Reminder stage",
  "Days late",
  "Due date",
  "Priority",
  "Alphabetical",
];
const filters = [
  "Project",
  "Owed by",
  "Priority",
  "Stage",
  "Status",
  "Requested by",
  "Issues",
];
const modes = ["Side peek", "Centre peek"];
export default function Register({
  book,
  message,
  onBook,
  themeSwitch,
}: {
  book: Book;
  themeSwitch: ReactNode;
  message: string;
  onBook: (b: Book) => void;
}) {
  const a = inspect(book);
  const [person, compose] = useState("");
  const views = {
    Overdue: a.overdue,
    "All items": book.items,
    Received: book.items.filter(
      (row) => row.Status.toLowerCase() === "received",
    ),
    Drafts: [] as Row[],
    Issues: [...a.issues.keys()],
  };
  const [tab, setTab] = useState<keyof typeof views>("Overdue");
  const [by, setBy] = useState("Person");
  const [query, search] = useState("");
  const [filter, setFilter] = useState<Record<string, string>>({});
  const [sort, setSort] = useState(sortOptions[0]);
  const [selected, select] = useState("");
  const [mode, setMode] = useState<Mode>("Side peek");
  const [receipt, receive] = useState("");
  const [choices, setChoices] = useState<Record<string, string>>({});
  const searchBox = useRef<HTMLInputElement>(null);
  const [feedback, notify] = useState("");
  const [undo, canUndo] = useState(false);
  const [hidden, dismiss] = useState("");
  const pending = useRef(false);
  const active = book.items.find((r) => r._row === selected);
  const received = book.items.find((r) => r._row === receipt);
  function open(r: Row) {
    if (!selected) {
      const preferred = localStorage.getItem("relay.peek");
      setMode(preferred === "Centre peek" ? preferred : "Side peek");
    }
    if (selected !== r._row) notify("");
    select(r._row);
  }
  const save: Save = async (change) => {
    if (pending.current) {
      notify("Still saving. Retry your last change.");
      return false;
    }
    pending.current = true;
    notify("Saving…");
    try {
      const data = await patchWorkbook(book.id, change);
      onBook(data.book);
      canUndo(change.kind !== "undo");
      notify(
        {
          undo: "Change undone",
          priority: "Priority updated",
          due: "Due date updated",
          received: "Item received",
          status: "Status updated",
          escalation: "Escalation contact saved",
          email: "Contact email updated",
        }[change.kind],
      );
      if (change.kind === "received") select("");
      return true;
    } catch (e) {
      notify(e instanceof Error ? e.message : "Save failed");
      return false;
    } finally {
      pending.current = false;
    }
  };
  const undoLatest = useEffectEvent(() => {
    void save({ kind: "undo" });
  });
  useEffect(() => {
    if (!undo || person || tab === "Drafts") return;
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.repeat ||
        e.shiftKey ||
        e.altKey ||
        !(e.ctrlKey || e.metaKey) ||
        e.key.toLowerCase() !== "z"
      )
        return;
      if (
        e.target instanceof HTMLElement &&
        e.target.closest("input,textarea,select,[contenteditable=true],form")
      )
        return;
      if (pending.current) return;
      e.preventDefault();
      undoLatest();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [undo, person, tab]);

  const notice = feedback && (
    <div role="status" className="feedback edit-notice">
      <span>{feedback}</span>
      {undo && feedback !== "Saving…" && (
        <button
          className="undo-action"
          title="Undo last change (Ctrl+Z)"
          onClick={() => save({ kind: "undo" })}
        >
          Undo
        </button>
      )}
      <button aria-label="Dismiss message" onClick={() => notify("")}>
        <X size={15} />
      </button>
    </div>
  );
  const value = (r: Row, k: string) =>
    k === "Stage"
      ? a.timings.get(r)?.stage || "None"
      : k === "Issues"
        ? a.issues.has(r)
          ? "Flagged"
          : "Clear"
        : r[k] || "Missing";
  const ranking = (r: Row) => {
    const t = a.timings.get(r);
    return t ? order.indexOf(t.stage) : order.length;
  };
  const rows = views[tab]
    .filter(
      (r) =>
        Object.entries(filter).every(([k, v]) => !v || value(r, k) === v) &&
        [...Object.values(r), value(r, "Stage"), ...(a.issues.get(r) || [])]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort((r, s) => {
      switch (sort) {
        case "Days late":
          return (
            (a.timings.get(s)?.daysLate || 0) -
            (a.timings.get(r)?.daysLate || 0)
          );
        case "Due date":
          return (r["Date due"] || "z").localeCompare(s["Date due"] || "z");
        case "Priority":
          return (
            priorities.indexOf(r.Priority) - priorities.indexOf(s.Priority)
          );
        case "Alphabetical":
          return r.Item.localeCompare(s.Item);
        default:
          return ranking(r) - ranking(s);
      }
    });
  const groups = a.group(by === "Person" ? "Person" : "Project", rows);
  if (sort === "Alphabetical")
    groups.sort((a, b) => a.label.localeCompare(b.label));
  const chips = Object.entries(filter).filter(([, v]) => v);
  const overdue = tab === "Overdue";
  const [preview, setPreview] = useState(false);
  const shortcuts = tab === "All items" || tab === "Received";
  function emailAction(r: Row, icon = false) {
    const key = JSON.stringify([r["Owed by"], r.Organisation]);
    const existing = book.drafts?.find((d) => d.key === key);
    const eligible = a.timings.has(r) && a.plan(r).items.includes(r);
    const received = r.Status.toLowerCase() === "received";
    if (
      !eligible &&
      !(received && existing && referencesItem(existing, r, book.items))
    )
      return null;
    const label = existing ? "View draft" : "Write email";
    const title = label + " for " + r["Owed by"];
    return (
      <button
        className={icon ? "rowMail" : "mailOpen"}
        title={title}
        aria-label={icon ? title : label}
        onClick={() => {
          notify("");
          select("");
          setPreview(received);
          compose(key);
        }}
      >
        <Mail size={16} />
        {(!icon || tab === "All items") && label}
      </button>
    );
  }
  function table(items: Row[]) {
    const other = overdue && by === "Project" ? "Owed by" : "Project";
    const heads = overdue
      ? ["Item", other, "Priority", "Due date", "Days late", "Stage"]
      : [
          "Item",
          "Project",
          "Owed by",
          "Priority",
          "Due date",
          tab === "Received"
            ? "Date received"
            : tab === "Issues"
              ? "Issue"
              : "Status",
        ];
    return (
      <div className="table-wrap">
        <table data-view={tab}>
          <thead>
            <tr>
              {heads.map((h) => (
                <th key={h}>{h}</th>
              ))}
              {shortcuts && (
                <th className="mailColumn">
                  <span className="sr-only">Email</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {items.map((r) => {
              const t = a.timings.get(r);
              return (
                <tr key={r._row} data-selected={r === active}>
                  <td>
                    <button className="item" onClick={() => open(r)}>
                      {r.Item || "Untitled item"}
                      <small>{r["Item ID"]}</small>
                    </button>
                  </td>
                  <td>{r[other]}</td>
                  {!overdue && <td>{r["Owed by"]}</td>}
                  <td>
                    <Priority r={r} save={save} />
                  </td>
                  <td>
                    <Due today={a.today} r={r} save={save} />
                  </td>
                  {t && overdue ? (
                    <>
                      <td className="late">{t.daysLate}</td>
                      <td>
                        <Badge stage={t.stage} />
                        {t.next && (
                          <small className="until">
                            Until {dateText(t.next, true)}
                          </small>
                        )}
                      </td>
                    </>
                  ) : (
                    <td>
                      {tab === "Received" ? (
                        r["Date received"] ? (
                          dateText(r["Date received"], true)
                        ) : (
                          "—"
                        )
                      ) : tab === "Issues" ? (
                        <button className="issue-link" onClick={() => open(r)}>
                          {a.issues.get(r)?.join(", ")} →
                        </button>
                      ) : (
                        <Status
                          r={r}
                          save={save}
                          receive={() => receive(r._row)}
                        />
                      )}
                    </td>
                  )}
                  {shortcuts && (
                    <td className="mailColumn">{emailAction(r, true)}</td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <main className="register">
      <h1>Outstanding items</h1>
      <p title={book.name}>
        {dateText(a.today, true)} <span>·</span> {book.name}
      </p>
      {message && message !== hidden && (
        <div className="feedback" role="status">
          <span>{message}</span>
          <button aria-label="Dismiss import" onClick={() => dismiss(message)}>
            <X size={15} />
          </button>
        </div>
      )}
      <div className="toolbar">
        <nav>
          {Object.entries(views).map(([name, list]) => (
            <button
              key={name}
              aria-pressed={name === tab}
              onClick={() => {
                if (name !== tab || selected) notify("");
                setTab(name as keyof typeof views);
                select("");
              }}
            >
              {name}{" "}
              <span>
                {name === "Drafts" ? (book.drafts?.length ?? 0) : list.length}
              </span>
            </button>
          ))}
        </nav>
        {tab !== "Drafts" && (
          <div className="tools">
            <div className="search-box">
              <Search size={17} />
              <input
                placeholder="Search items…"
                aria-label="Search items"
                type="text"
                ref={searchBox}
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              {query && (
                <button
                  aria-label="Clear search"
                  onClick={() => {
                    search("");
                    searchBox.current?.focus();
                  }}
                >
                  <X size={15} />
                </button>
              )}
            </div>
            <Popup
              button={
                <button>
                  <SlidersHorizontal size={17} />
                  Filter{chips.length ? " (" + chips.length + ")" : ""}
                </button>
              }
            >
              <div className="filter-grid">
                <div className="filter-title">
                  <strong>Filters</strong>
                  <button
                    type="button"
                    disabled={!chips.length}
                    onClick={() => setFilter({})}
                  >
                    Reset filters
                  </button>
                </div>
                {filters.map((k) => (
                  <label key={k}>
                    {k === "Owed by" ? "Person" : k}
                    <Pick
                      label={"Filter " + k}
                      value={filter[k] || "Any"}
                      options={[
                        "Any",
                        ...new Set(book.items.map((r) => value(r, k)).sort()),
                      ]}
                      onPick={(v) =>
                        setFilter({ ...filter, [k]: v === "Any" ? "" : v })
                      }
                    />
                  </label>
                ))}
              </div>
            </Popup>
            <Popup
              button={
                <button>
                  <ArrowUpDown size={17} />
                  {sort === sortOptions[0] ? "Sort" : sort}
                </button>
              }
            >
              {sortOptions.map((s) => (
                <button
                  key={s}
                  className="option"
                  aria-pressed={sort === s}
                  onClick={() => setSort(s)}
                >
                  {s}
                  {sort === s && <Check size={15} />}
                </button>
              ))}
            </Popup>
          </div>
        )}
      </div>
      {tab === "Drafts" ? (
        <Drafts book={book} onBook={onBook} open={compose} />
      ) : (
        <>
          <div className="options">
            {overdue && (
              <>
                Group by{" "}
                <Pick
                  label="Group by"
                  value={by}
                  options={["Person", "Project"]}
                  onPick={(v) => {
                    if (v !== by) notify("");
                    setBy(v);
                  }}
                />
              </>
            )}
            {chips.map(([k, v]) => (
              <button
                className="chip"
                key={k}
                onClick={() => setFilter({ ...filter, [k]: "" })}
              >
                {k}: {v}
                <X size={14} />
              </button>
            ))}
          </div>
          {overdue
            ? groups.map(({ key, label, rows: members }) => {
                const stage = order.find((s) =>
                  members.some((r) => a.timings.get(r)?.stage === s),
                )!;
                const problems = members.filter((r) => a.issues.has(r));
                const p =
                  by === "Person" ? a.plan(members[0], choices[key]) : null;
                return (
                  <details className="cluster" key={by + key}>
                    <summary>
                      <ChevronRight size={18} />
                      <strong>{label}</strong>
                      <span>
                        {members.length}{" "}
                        {members.length === 1 ? "item" : "items"}
                      </span>
                      <div className="summary-tags">
                        {problems.length > 0 && stage !== "Check data" && (
                          <Badge stage="Check data" />
                        )}
                        <Badge stage={stage} />
                      </div>
                      {p && p.items.length > 0 && (
                        <Compose
                          existing={!!book.drafts?.some((d) => d.key === key)}
                          open={() => {
                            notify("");
                            compose(key);
                          }}
                        />
                      )}
                    </summary>
                    {problems.map((r) => (
                      <Warning
                        key={r._row}
                        r={r}
                        save={save}
                        a={a}
                        openItem={() => open(r)}
                      />
                    ))}
                    {table(members)}
                    {p && p.senders.length > 1 && (
                      <div className="sender">
                        Reminder sender{" "}
                        <Pick
                          label="Reminder sender"
                          value={p.sender || ""}
                          options={p.senders}
                          onPick={(v) => setChoices({ ...choices, [key]: v })}
                        >
                          {p.sender || "Choose requester"}
                        </Pick>
                      </div>
                    )}
                  </details>
                );
              })
            : table(rows)}
          {!rows.length && (
            <p className="py-10 text-center">No matching items</p>
          )}
        </>
      )}{" "}
      {person && (
        <Editor
          book={book}
          onBook={onBook}
          person={person}
          preview={preview}
          choice={choices[person]}
          inspectItem={(row) => {
            setPreview(false);
            compose("");
            open(row);
          }}
          close={() => {
            setPreview(false);
            compose("");
          }}
        />
      )}{" "}
      {!active && notice && <aside className="toast">{notice}</aside>}
      {active && (
        <Detail
          emailAction={emailAction(active)}
          themeSwitch={themeSwitch}
          r={active}
          a={a}
          save={save}
          mode={mode}
          close={() => {
            notify("");
            select("");
          }}
          notice={notice}
          receive={() => receive(active._row)}
          switchMode={(m) => {
            if (m !== mode) notify("");
            setMode(m);
            if (modes.includes(m)) localStorage.setItem("relay.peek", m);
          }}
        />
      )}
      {received && (
        <Receipt
          r={received}
          today={a.today}
          save={save}
          close={() => receive("")}
        />
      )}
    </main>
  );
}
