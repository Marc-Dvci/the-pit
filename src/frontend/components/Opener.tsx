import { useEffect, useState } from "react";
import type { ShopReport } from "../../app/pit";
import { call } from "../api";
import { useSlip } from "../slip";

/** Opens the shop on a real project: every dated ticket, release and running sprint gets a book. */
export function OpenShop({ onOpened }: { onOpened?: () => void }) {
  const slip = useSlip();
  const [projects, setProjects] = useState<{ key: string; name: string }[]>([]);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    void call<{ key: string; name: string }[]>("projects")
      .then((list) => {
        setProjects(list);
        setKey((k) => k || (list[0]?.key ?? ""));
      })
      .catch((e: Error) => setErr(e.message));
  }, []);

  async function open() {
    setBusy(true);
    setErr(null);
    setLine(`Clive is reading ${key}. He reads everything, and enjoys none of it.`);
    try {
      let r: ShopReport;
      // One call opens what it can inside Forge's time limit. Carry on until the project is done.
      for (let i = 0; i < 12; i++) {
        r = await call<ShopReport>("open-shop", { projectKey: key });
        setLine(r.line);
        if (r.finished) {
          // The first book replaces the empty floor, and this form with it: say it where it will be seen.
          slip.toast(r.line, "ok");
          break;
        }
      }
      onOpened?.();
    } catch (e) {
      setLine(null);
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="opener-shop">
      <div className="field">
        <label htmlFor="shop-project">Your project</label>
        <select id="shop-project" value={key} onChange={(e) => setKey(e.target.value)}>
          {projects.map((p) => (
            <option key={p.key} value={p.key}>
              {p.name === p.key ? p.key : `${p.name} (${p.key})`}
            </option>
          ))}
        </select>
        <button className="chalk-btn solid" disabled={busy || !key} onClick={() => void open()}>
          {busy ? "Opening…" : "Open the books"}
        </button>
      </div>
      {line && (
        <p className="ok-line" role="status">
          {line}
        </p>
      )}
      {err && (
        <p className="err-line" role="alert">
          {err}
        </p>
      )}
    </div>
  );
}

/** A book on any question JQL can answer: how many turn up, or whether enough of them do. */
export function AskTheRoom({ onOpened }: { onOpened?: () => void }) {
  const [question, setQuestion] = useState("");
  const [jql, setJql] = useState("");
  const [days, setDays] = useState(7);
  const [kind, setKind] = useState<"count" | "jql">("count");
  const [atLeast, setAtLeast] = useState(1);
  const [line, setLine] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function ask() {
    setErr(null);
    setLine(null);
    try {
      await call(kind === "count" ? "open-count" : "open-jql", { question, jql, days, atLeast });
      setLine("Book open. Jira will settle it, so choose your JQL as you would a referee.");
      setQuestion("");
      onOpened?.();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  return (
    <div>
      <div className="field">
        <label htmlFor="ask-q">Question</label>
        <input
          id="ask-q"
          className="wide"
          value={question}
          maxLength={140}
          placeholder="How many bugs get raised this week?"
          onChange={(e) => setQuestion(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="ask-jql">JQL that answers it</label>
        <input
          id="ask-jql"
          className="wide"
          value={jql}
          placeholder="project = OPS AND issuetype = Bug"
          onChange={(e) => setJql(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="ask-kind">Settle on</label>
        <select
          id="ask-kind"
          value={kind}
          onChange={(e) => setKind(e.target.value as "count" | "jql")}
        >
          <option value="count">how many are created</option>
          <option value="jql">whether enough match at the end</option>
        </select>
        {kind === "jql" && (
          <>
            <label htmlFor="ask-n">At least</label>
            <input
              id="ask-n"
              type="number"
              min={1}
              value={atLeast}
              onChange={(e) => setAtLeast(Number(e.target.value))}
            />
          </>
        )}
        <label htmlFor="ask-d">in</label>
        <input
          id="ask-d"
          type="number"
          min={1}
          max={kind === "count" ? 31 : 90}
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
        />
        <span className="muted">days</span>
        <button className="chalk-btn" disabled={!question || !jql} onClick={() => void ask()}>
          Open the book
        </button>
      </div>
      {line && (
        <p className="ok-line" role="status">
          {line}
        </p>
      )}
      {err && (
        <p className="err-line" role="alert">
          {err}
        </p>
      )}
    </div>
  );
}
