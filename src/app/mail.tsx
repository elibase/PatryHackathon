import { useEffect, useState, useRef, useEffectEvent } from "react";
import * as Pop from "@radix-ui/react-popover";
import * as Dialog from "@radix-ui/react-dialog";
import {
  PanelRight,
  Columns2,
  Minimize2,
  ChevronLeft,
  ChevronRight,
  TriangleAlert,
  Square,
  Maximize2,
  X,
  Sparkles,
  Copy,
  Mail,
} from "lucide-react";
import {
  context,
  initial,
  styles,
  toneFor,
  type Tone,
  checks,
  eligible,
  due,
  type Draft,
} from "@/lib/drafts";
import type { Book } from "@/lib/workbook";
import { Pick, ContactForm, Due, patchWorkbook, type Save } from "./controls";
import "./mail.css";

type Props = { book: Book; onBook: (book: Book) => void };
async function request(
  book: Book,
  action: string,
  draft?: Draft,
  keys?: string[],
  instructions = "",
  confirmed = false,
) {
  const res = await fetch("/api/drafts", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-relay": "draft" },
    body: JSON.stringify({
      id: book.id,
      action,
      draft,
      keys,
      instructions,
      confirmed,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error);
  return data;
}
function message(e: unknown) {
  return e instanceof Error ? e.message : "Please retry.";
}
export function Editor({
  preview,
  book,
  onBook,
  person,
  choice,
  inspectItem,
  close,
}: Props & {
  preview: boolean;
  person: string;
  choice?: string;
  inspectItem: (r: Book["items"][number]) => void;
  close: () => void;
}) {
  const saved = book.drafts?.find((d) => d.key === person);
  const [d, set] = useState(() => saved ?? initial(book, person, choice));
  const [mode, layout] = useState("Side peek");
  const [undo, remember] = useState<Draft>();
  const [busy, working] = useState("");
  const [error, fail] = useState("");
  const [copied, copy] = useState(false);
  const [dirty, mark] = useState(false);
  const [saveFailed, failed] = useState(false);
  const revision = useRef(0);
  const closing = useRef(false);
  const lock = useRef(false);
  const c = context(book, person, d.sender);
  const issues = checks(c, d);
  const [prompt, setPrompt] = useState("");
  const [popover, show] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [started, start] = useState(!!(d.body.trim() || d.subject.trim()));
  const [cursor, move] = useState(0);
  const [resolving, resolve] = useState("");
  const visible = issues.filter(
    (x) => started || !["Enter a subject", "Write an email"].includes(x.label),
  );
  const index = Math.min(cursor, visible.length - 1);
  const issue = visible[index];
  function step(offset: number) {
    move((index + offset + visible.length) % visible.length);
    resolve("");
  }
  const frozen =
    preview || d.approved || !c.items.length || (!!busy && busy !== "save");
  const editor = useRef<HTMLDivElement>(null);
  const inactive = !c.items.length;
  const problem = issue && c.problemFor(issue.label);
  const contact = problem && c.contactFor(problem);
  const [fixOpen, setFixOpen] = useState(false);
  const [fixError, report] = useState("");
  const repair: Save = async (change) => {
    if (lock.current || dirty) return false;
    lock.current = true;
    working("repair");
    report("");
    try {
      const { book: next } = await patchWorkbook(book.id, change);
      const refreshed =
        next.drafts?.find((x) => x.key === person) ??
        initial(next, person, d.sender);
      onBook(next);
      set(refreshed);
      setFixOpen(false);
      move(0);
      resolve("");
      fail("");
      remember(undefined);
      return true;
    } catch (e) {
      report(message(e));
      return false;
    } finally {
      lock.current = false;
      working("");
    }
  };
  function locate() {
    if (!issue) return;
    const { label } = issue;
    const root = editor.current;
    if (!root) return;
    const field =
      label === "Enter a subject"
        ? "[placeholder='Enter a subject']"
        : label === "Choose a requester in From"
          ? ".mailLine button"
          : label === "Check CC address"
            ? ".mailLine input[placeholder='Optional']"
            : "textarea[aria-label='Email body']";
    const el = root.querySelector<HTMLElement>(field);
    if (!el) return;
    el.focus();
    el.scrollIntoView({ block: "center" });
    if (el instanceof HTMLTextAreaElement && el === bodyRef.current) {
      const r = c.related.find(
        (r) => r["Item ID"] && label.includes(r["Item ID"]),
      );
      const text = d.body.toLowerCase();
      const match = r
        ? [r.Item, r["Item ID"]]
            .filter(Boolean)
            .find((v) => text.includes(v.toLowerCase()))
        : undefined;
      const at = match ? text.indexOf(match.toLowerCase()) : -1;
      const pos =
        at >= 0
          ? at
          : Math.max(
              0,
              d.body.search(/\n+(?:sincerely|regards|thanks|best)/i) === -1
                ? d.body.length
                : d.body.search(/\n+(?:sincerely|regards|thanks|best)/i),
            );
      el.setSelectionRange(pos, pos + (match?.length ?? 0));
      resolve(label);
    }
  }
  const tone = toneFor(c, d);
  const explanation = c.required
    ? "Copy the escalation contact, explain the impact and request a delivery date."
    : c.stage === "Friendly"
      ? "Mention each item and its due date."
      : "Ask for a delivery date.";
  const refining = !!(d.subject.trim() || d.body.trim());
  const disabled =
    !!busy ||
    dirty ||
    !c.sender ||
    c.blockers.some((x) => x !== "Missing escalation contact");
  function update(patch: Partial<Draft>) {
    if (patch.body !== undefined || patch.subject !== undefined) start(true);
    revision.current++;
    set({
      ...d,
      ...patch,
      stale:
        patch.body !== undefined && patch.body !== d.body ? false : d.stale,
    });
    remember(undefined);
    mark(true);
    failed(false);
    fail("");
    copy(false);
  }
  async function save() {
    if (lock.current) return;
    lock.current = true;
    const start = revision.current;
    working("save");
    try {
      const result = await request(book, "save", d);
      onBook(result.book);
      if (start === revision.current) {
        set(result.book.drafts.find((draft: Draft) => draft.key === person));
        mark(false);
        if (closing.current) close();
        closing.current = false;
      }
    } catch (e) {
      closing.current = false;
      failed(true);
      fail(message(e));
    } finally {
      lock.current = false;
      working("");
    }
  }
  const autosave = useEffectEvent(() => {
    void save();
  });
  useEffect(() => {
    if (!dirty || busy || saveFailed) return;
    const timer = setTimeout(autosave, 350);
    return () => clearTimeout(timer);
  }, [d, dirty, busy, saveFailed]);
  async function run(action: string, fresh = false) {
    if (
      action === "approve" &&
      issues.length &&
      !confirm(
        issues.map((i) => i.label).join("\n") +
          "\n\nApprove despite these warnings?",
      )
    )
      return;
    show(false);
    if (lock.current) return;
    working(action);
    lock.current = true;
    fail("");
    try {
      const data = await request(
        book,
        action,
        fresh ? { ...d, subject: "", body: "" } : d,
        [person],
        action === "generate" && refining && !fresh ? prompt : "",
        action === "approve" && !!issues.length,
      );
      if (action === "generate") {
        update({ subject: data.subject, body: data.body });
        remember(d);
        setPrompt("");
      } else {
        onBook(data.book);
        set(data.book.drafts.find((x: Draft) => x.key === person));
        remember(undefined);
      }
    } catch (e) {
      fail(message(e));
    } finally {
      working("");
      lock.current = false;
    }
  }
  function exit() {
    if (busy === "save") {
      closing.current = true;
      return;
    }
    if (busy) return;
    if (dirty && !saveFailed) {
      closing.current = true;
      void save();
      return;
    }
    if (!dirty || confirm("Discard unsaved changes?")) close();
  }
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v) exit();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="mailShade" />
        <Dialog.Content
          aria-describedby={undefined}
          className="mailEditor"
          data-mode={mode}
        >
          <header>
            <Dialog.Title>Email draft</Dialog.Title>
            {["Side peek", "Centre peek", "Full screen"].map((m, i) => {
              const Icon = [PanelRight, Square, Maximize2][i];
              return (
                <button
                  key={m}
                  title={m}
                  aria-label={m}
                  aria-pressed={mode === m}
                  onClick={() => layout(m)}
                >
                  <Icon size={17} />
                </button>
              );
            })}
            <button aria-label="Close draft" onClick={exit}>
              <X size={19} />
            </button>
          </header>
          <div className="mailScroll" ref={editor}>
            <div className="mailLine">
              <span>To</span>
              <strong>{c.name}</strong> {c.to || "Address unavailable"}
            </div>
            <div className="mailLine">
              <span>From</span>
              {c.senders.length > 1 && !frozen ? (
                <Pick
                  label="Requester"
                  options={c.senders}
                  value={d.sender}
                  onPick={(sender) => update({ sender })}
                >
                  {d.sender || "Choose requester"}
                </Pick>
              ) : (
                d.sender ||
                (c.senders.length > 1
                  ? "Choose requester"
                  : c.related[0]?.["Requested by"]) ||
                "Unavailable"
              )}
            </div>
            <label className="mailLine">
              <span>CC</span>
              {c.required ? (
                <strong title={explanation}>
                  {d.cc || "Missing escalation contact"} · Required
                </strong>
              ) : (
                <input
                  disabled={frozen}
                  placeholder="Optional"
                  value={d.cc}
                  onChange={(e) => update({ cc: e.target.value })}
                />
              )}
            </label>
            <label className="mailLine">
              <span>Subject</span>
              <input
                disabled={frozen}
                maxLength={500}
                placeholder="Enter a subject"
                value={d.subject}
                onChange={(e) => update({ subject: e.target.value })}
              />
            </label>
            <details className="mailSource">
              <summary>
                {c.items.length} source item{c.items.length === 1 ? "" : "s"} ·{" "}
                {c.stage || "No longer overdue"}
              </summary>
              {c.items.length > 0 && (
                <p>
                  Reminders resume after {c.interval} days. Escalation starts
                  after {c.threshold} reminders.{" "}
                  {c.items.length > 1 &&
                    "The highest eligible stage applies across projects."}
                </p>
              )}
              {c.items.map((r) => (
                <p key={r._row}>
                  <b>{r["Item ID"]}</b> · {r.Item} · {r.Project} · Due {due(r)}
                  {r.Blocking && " · Blocks " + r.Blocking}
                  <br />
                  {c.stageOf(r)} · {r["Reminders sent"]} prior{" "}
                  {r["Reminders sent"] === "1" ? "reminder" : "reminders"}
                  {r["Last reminder"] && " · Last sent " + r["Last reminder"]}
                </p>
              ))}
            </details>
            {!inactive && (
              <>
                <div className="mailTone">
                  Tone{" "}
                  <span className="toneChoice" data-tone={tone}>
                    {frozen ? (
                      tone
                    ) : (
                      <Pick
                        label="Writing tone"
                        value={tone}
                        options={Object.keys(styles)}
                        onPick={(v) => update({ tone: v as Tone })}
                      />
                    )}
                  </span>
                  {!preview &&
                    !d.approved &&
                    (refining ? (
                      <Pop.Root open={popover} onOpenChange={show}>
                        <Pop.Trigger asChild>
                          <button className="generate" disabled={disabled}>
                            <Sparkles size={16} />
                            {busy === "generate" ? "Refining..." : "Refine"}
                          </button>
                        </Pop.Trigger>
                        <Pop.Portal>
                          <Pop.Content
                            align="end"
                            sideOffset={8}
                            collisionPadding={12}
                            className="refiner"
                            aria-label="Refine email"
                          >
                            <strong>Refine email</strong>
                            <textarea
                              aria-label="Refinement instructions"
                              maxLength={600}
                              value={prompt}
                              onChange={(e) => setPrompt(e.target.value)}
                              placeholder="Optional - leave blank to improve clarity and grammar"
                            />
                            <div>
                              {[
                                "Shorter",
                                "Longer",
                                "More professional",
                                "More polite",
                                "More direct",
                              ].map((label) => (
                                <button
                                  key={label}
                                  onClick={() =>
                                    setPrompt(
                                      "Make the email " +
                                        label.toLowerCase() +
                                        ".",
                                    )
                                  }
                                >
                                  {label}
                                </button>
                              ))}
                            </div>
                            <footer>
                              <button onClick={() => show(false)}>
                                Cancel
                              </button>
                              <button
                                className="mailPrimary"
                                disabled={disabled}
                                onClick={() => run("generate")}
                              >
                                <Sparkles size={15} />
                                Refine
                              </button>
                            </footer>
                          </Pop.Content>
                        </Pop.Portal>
                      </Pop.Root>
                    ) : (
                      <button
                        className="generate"
                        disabled={disabled}
                        onClick={() => run("generate")}
                      >
                        <Sparkles size={16} />
                        {busy === "generate" ? "Generating..." : "Generate"}
                      </button>
                    ))}
                </div>
                <p className="mailHint">
                  {styles[tone]} {explanation}
                  {refining &&
                    !preview &&
                    !d.approved &&
                    " Use Refine to apply this tone."}
                </p>
              </>
            )}
            <textarea
              ref={bodyRef}
              aria-label="Email body"
              disabled={frozen}
              maxLength={16000}
              placeholder="Write your email…"
              value={d.body}
              onChange={(e) => update({ body: e.target.value })}
            />
            {undo && (
              <div className="mailTone">
                AI changes applied{" "}
                <button
                  onClick={() =>
                    update({ body: undo.body, subject: undo.subject })
                  }
                >
                  Undo
                </button>
              </div>
            )}
          </div>
          {error && (
            <div className="mailError" role="alert">
              {error}{" "}
              {saveFailed && (
                <button
                  onClick={() => {
                    failed(false);
                    fail("");
                  }}
                >
                  Retry
                </button>
              )}
            </div>
          )}
          {preview ? (
            <div className="mailNext">
              Recipient draft preview. Received items do not trigger reminders.
            </div>
          ) : inactive ? (
            <div className="mailNext">
              {c.inactive}. This draft is read-only.{" "}
              {c.related.map((r) => (
                <button key={r._row} onClick={() => inspectItem(r)}>
                  {r["Item ID"]} - {r.Status}
                </button>
              ))}
            </div>
          ) : (
            !d.approved &&
            issue && (
              <div className="mailIssues">
                <div className="mailNext" data-warning={!!issue.warning}>
                  <TriangleAlert
                    size={16}
                    aria-label={issue.warning ? "Warning" : "Required"}
                  />
                  <span aria-live="polite">
                    {issue.label}
                    {issue.insert && resolving === issue.label && (
                      <small>Include {issue.insert}</small>
                    )}
                  </span>
                  {visible.length > 1 && (
                    <div className="issueArrows">
                      <button
                        aria-label="Previous issue"
                        onClick={() => step(-1)}
                      >
                        <ChevronLeft size={15} />
                      </button>
                      {index + 1} of {visible.length}
                      <button aria-label="Next issue" onClick={() => step(1)}>
                        <ChevronRight size={15} />
                      </button>
                    </div>
                  )}
                  {issue.label.startsWith("Source items changed") ? (
                    <button
                      disabled={disabled}
                      onClick={() => run("generate", true)}
                    >
                      Update draft
                    </button>
                  ) : problem ? (
                    <Pop.Root
                      open={fixOpen}
                      onOpenChange={(v) => {
                        if (busy !== "repair") {
                          setFixOpen(v);
                          report("");
                        }
                      }}
                    >
                      <Pop.Trigger asChild>
                        <button disabled={dirty || !!busy}>Resolve</button>
                      </Pop.Trigger>
                      <Pop.Portal>
                        <Pop.Content
                          className="relay-menu popup"
                          side="top"
                          align="end"
                          sideOffset={8}
                          collisionPadding={12}
                          aria-label="Resolve workbook issue"
                        >
                          {contact &&
                          (issue.label === "Missing escalation contact" ||
                            issue.label.toLowerCase().includes("email")) ? (
                            <ContactForm
                              r={problem}
                              save={repair}
                              contact={contact}
                              escalation={
                                issue.label === "Missing escalation contact"
                              }
                            />
                          ) : issue.label === "Due before requested" ? (
                            <>
                              <strong>
                                Correct due date for {problem["Item ID"]}
                              </strong>
                              <p>
                                Requested {problem["Date requested"]}. Choose
                                this date or later.
                              </p>
                              <Due
                                r={problem}
                                today={c.today}
                                long
                                save={repair}
                              />
                            </>
                          ) : (
                            <>
                              <strong>
                                {problem["Item ID"]} - {issue.label}
                              </strong>
                              <p>
                                Correct this entry in the source workbook before
                                reimporting.
                              </p>
                            </>
                          )}
                          {fixError && (
                            <div role="alert" style={{ color: "var(--late)" }}>
                              {fixError}
                            </div>
                          )}
                        </Pop.Content>
                      </Pop.Portal>
                    </Pop.Root>
                  ) : issue.insert && resolving === issue.label ? (
                    <button
                      disabled={disabled}
                      onClick={() => {
                        setPrompt(
                          (
                            "Address this issue while preserving the rest of the draft: " +
                            issue.label +
                            ". Include " +
                            issue.insert
                          ).slice(0, 600),
                        );
                        show(true);
                      }}
                    >
                      <Sparkles size={14} /> Fix with AI
                    </button>
                  ) : (
                    <button disabled={frozen} onClick={locate}>
                      Resolve
                    </button>
                  )}
                </div>
              </div>
            )
          )}
          <footer>
            <small>{dirty ? "Unsaved" : saved ? "Saved" : ""}</small>
            <button
              disabled={!d.body}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(d.body);
                  copy(true);
                } catch {
                  fail("Select and copy the text manually.");
                }
              }}
            >
              <Copy size={15} />
              {copied ? "Copied" : "Copy"}
            </button>
            {preview || inactive ? null : d.approved ? (
              <button onClick={() => run("edit")}>Edit draft</button>
            ) : (
              <button
                className="mailPrimary"
                disabled={
                  !!busy ||
                  dirty ||
                  ((started || !!visible.length) && !eligible(c, d))
                }
                onClick={() => {
                  if (!started && !eligible(c, d)) {
                    start(true);
                    return;
                  }
                  void run("approve");
                }}
              >
                Approve draft
              </button>
            )}
            <button disabled={!!busy} onClick={exit}>
              {preview || inactive || d.approved ? "Done" : "Skip"}
            </button>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function Drafts({
  book,
  onBook,
  open,
}: Props & { open: (key: string) => void }) {
  const [pair, compare] = useState<string[]>([]);
  const [full, expand] = useState(false);
  const [query, search] = useState("");
  const [filter, choose] = useState("All drafts");
  const [keys, select] = useState<string[]>([]);
  const [busy, working] = useState(false);
  const [error, fail] = useState("");
  const rows = (book.drafts ?? [])
    .map((d) => {
      const c = context(book, d.key, d.sender);
      const reason = checks(c, d).find((x) => !x.warning)?.label;
      return {
        d,
        c,
        reason,
        status: !c.items.length
          ? "Inactive"
          : d.approved
            ? "Approved"
            : reason
              ? "Blocked"
              : "Pending",
      };
    })
    .filter(
      ({ d, c, status }) =>
        (filter === "All drafts" || filter === status) &&
        (c.name + " " + d.subject).toLowerCase().includes(query.toLowerCase()),
    );
  const selected = rows.filter(({ d }) => keys.includes(d.key));
  const count = selected.filter(({ d, c }) => eligible(c, d)).length;
  async function approveOne(d: Draft) {
    const c = context(book, d.key, d.sender);
    const warnings = checks(c, d);
    if (!eligible(c, d) || busy) return;
    if (
      warnings.length &&
      !confirm(
        warnings.map((i) => i.label).join("\n") +
          "\n\nApprove despite these warnings?",
      )
    )
      return;
    working(true);
    fail("");
    try {
      const result = await request(
        book,
        "approve",
        undefined,
        [d.key],
        "",
        !!warnings.length,
      );
      onBook(result.book);
    } catch (e) {
      fail(message(e));
    } finally {
      working(false);
    }
  }
  async function bulk(action: string) {
    const targets = selected.filter(({ d, c }) => eligible(c, d));
    if (action === "approve") {
      const warnings = targets.flatMap(({ c, d }) =>
        checks(c, d).map((i) => c.name + " - " + i.label),
      );
      if (
        !confirm(
          "Approve " +
            count +
            " selected draft(s)? " +
            (selected.length - count) +
            " will stay unchanged." +
            (warnings.length
              ? "\n\nConfirm these warnings before approval:\n" +
                warnings.join("\n")
              : ""),
        )
      )
        return;
    }
    if (
      action === "delete" &&
      !confirm(
        "Delete " +
          selected.length +
          " selected drafts? This cannot be undone.",
      )
    )
      return;
    working(true);
    fail("");
    try {
      const data = await request(
        book,
        action,
        undefined,
        (action === "approve" ? targets : selected).map(({ d }) => d.key),
        "",
        action === "approve",
      );
      onBook(data.book);
      select([]);
    } catch (e) {
      fail(message(e));
    } finally {
      working(false);
    }
  }
  return (
    <section className="mailList">
      {pair.length === 2 && (
        <Dialog.Root
          open
          onOpenChange={(v) => {
            if (!v && !busy) {
              compare([]);
              fail("");
            }
          }}
        >
          <Dialog.Portal>
            <Dialog.Overlay className="mailShade" />
            <Dialog.Content
              className="mailEditor compareDialog"
              data-mode={full ? "Full screen" : "Centre peek"}
              aria-describedby={undefined}
            >
              <header>
                <Dialog.Title>Compare drafts</Dialog.Title>
                <button
                  aria-label={full ? "Exit full screen" : "Full screen"}
                  onClick={() => expand(!full)}
                >
                  {full ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
                </button>
                <Dialog.Close aria-label="Close comparison" disabled={busy}>
                  <X size={20} />
                </Dialog.Close>
              </header>
              {error && (
                <div role="alert" className="mailError">
                  {error}
                </div>
              )}
              <div className="pairGrid">
                {pair.map((key) => {
                  const d = book.drafts?.find((x) => x.key === key);
                  if (!d) return null;
                  const c = context(book, key, d.sender);
                  const issues = checks(c, d);
                  return (
                    <article key={key}>
                      <div className="pairText">
                        <div className="pairTitle">
                          <h3>{c.name}</h3>
                          <span
                            className="toneChoice"
                            data-tone={toneFor(c, d)}
                          >
                            {toneFor(c, d)}
                          </span>
                        </div>
                        <dl>
                          <dt>To</dt>
                          <dd>{c.to || "Missing email"}</dd>
                          <dt>From</dt>
                          <dd>{d.sender || "Choose requester"}</dd>
                          {(d.cc || c.required) && (
                            <>
                              <dt>CC</dt>
                              <dd>{d.cc || "Missing escalation contact"}</dd>
                            </>
                          )}
                          <dt>Stage</dt>
                          <dd>{c.stage || "Inactive"}</dd>
                        </dl>
                        <h4>{d.subject || "(No subject)"}</h4>
                        <p>{d.body || "No message yet"}</p>
                      </div>
                      <footer>
                        {d.approved ? (
                          <span className="draftState" data-status="Approved">
                            Approved
                          </span>
                        ) : (
                          <>
                            <small>{issues[0]?.label || "Pending"}</small>
                            <button
                              className="mailPrimary"
                              disabled={busy || !eligible(c, d)}
                              onClick={() => approveOne(d)}
                            >
                              Approve draft
                            </button>
                          </>
                        )}
                      </footer>
                    </article>
                  );
                })}
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      )}

      <div className="mailTone">
        <Pick
          label="Draft status"
          options={["All drafts", "Pending", "Approved", "Blocked", "Inactive"]}
          value={filter}
          onPick={(v) => {
            choose(v);
            select([]);
          }}
        />
        <input
          aria-label="Search drafts"
          placeholder="Search drafts…"
          value={query}
          onChange={(e) => {
            search(e.target.value);
            select([]);
          }}
        />
      </div>
      {!!selected.length && (
        <div className="mailBulk">
          <strong>{selected.length} selected</strong>
          {selected.length === 2 && (
            <button
              className="compareOpen"
              disabled={busy}
              onClick={() => {
                fail("");
                expand(false);
                compare([...keys]);
              }}
            >
              <Columns2 size={16} />
              Compare
            </button>
          )}
          <button disabled={busy} onClick={() => bulk("delete")}>
            Delete selected
          </button>
          <button
            className="mailPrimary"
            disabled={busy || !count}
            onClick={() => bulk("approve")}
          >
            Approve selected ({count})
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {rows.length ? (
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="Select all visible drafts"
                    ref={(el) => {
                      if (el)
                        el.indeterminate =
                          !!selected.length && selected.length < rows.length;
                    }}
                    checked={selected.length === rows.length}
                    onChange={(e) =>
                      select(e.target.checked ? rows.map((x) => x.d.key) : [])
                    }
                  />
                </th>
                {["Recipient", "Subject", "Tone", "Status"].map((s) => (
                  <th key={s}>{s}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ d, c, reason, status }) => (
                <tr
                  key={d.key}
                  onClick={() => {
                    if (!busy) open(d.key);
                  }}
                >
                  <td>
                    <input
                      type="checkbox"
                      onClick={(e) => e.stopPropagation()}
                      aria-label={"Select " + c.name}
                      checked={keys.includes(d.key)}
                      onChange={(e) =>
                        select(
                          e.target.checked
                            ? [...keys, d.key]
                            : keys.filter((k) => k !== d.key),
                        )
                      }
                    />
                  </td>
                  <td>
                    <button disabled={busy}>{c.name}</button>
                  </td>
                  <td>{d.subject || "(No subject)"}</td>
                  <td>
                    {c.stage ? (
                      <span className="toneChoice" data-tone={toneFor(c, d)}>
                        {toneFor(c, d)}
                      </span>
                    ) : (
                      "-"
                    )}
                  </td>
                  <td>
                    <span
                      className="draftState"
                      data-status={status}
                      title={!c.items.length ? c.inactive : reason}
                    >
                      {status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="py-10 text-center">
          {book.drafts?.length
            ? "No matching drafts"
            : "Select Write email beside a person in Overdue to start a draft."}
        </p>
      )}
    </section>
  );
}
export function Compose({
  existing,
  open,
}: {
  existing: boolean;
  open: () => void;
}) {
  return (
    <button
      className="mailOpen"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        open();
      }}
    >
      <Mail size={16} />
      {existing ? "View draft" : "Write email"}
    </button>
  );
}
