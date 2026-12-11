import { useState } from "react";
import { pretend, replayIssues, resetReplay } from "../replay";

/** Replay only: play Jira, so the books settle the way they do on a site. */
export function Pretend({ issueKey }: { issueKey?: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  const issues = replayIssues().filter((i) => i.statusCategory !== "done" && i.dueDate);
  const [key, setKey] = useState(issueKey ?? issues[0]?.key ?? "BRL-1");
  const run = (label: string, fn: () => Promise<unknown>) => async () => {
    setMsg(null);
    await fn();
    setMsg(label);
  };
  return (
    <section className="pretend shop" aria-label="Pretend Jira">
      <h2>Pretend Jira</h2>
      <p className="muted">
        On a Jira site these happen in Jira and The Pit hears about them. Here, you play Jira.
      </p>
      <div className="field">
        <label htmlFor="pk">Work item</label>
        <select id="pk" value={key} onChange={(e) => setKey(e.target.value)}>
          {issues.map((i) => (
            <option key={i.key} value={i.key}>
              {i.key} · {i.summary.slice(0, 60)}
            </option>
          ))}
        </select>
        <button
          className="chalk-btn"
          onClick={run(`${key} moved to Done. Books settled.`, () => pretend.done(key))}
        >
          Move to Done
        </button>
        <button
          className="chalk-btn"
          onClick={run(`${key} due date moved. The book is void.`, () => pretend.moveDue(key, 10))}
        >
          Push the due date back 10 days
        </button>
      </div>
      <div className="field">
        <button
          className="chalk-btn"
          onClick={run("Brolly 2.8 released.", () => pretend.release())}
        >
          Release Brolly 2.8
        </button>
        <button
          className="chalk-btn"
          onClick={run("Sprint 12 closed.", () => pretend.closeSprint())}
        >
          Close Sprint 12
        </button>
        <button
          className="chalk-btn"
          onClick={run("Incident raised. A flash book is open.", () => pretend.incident())}
        >
          Raise an incident
        </button>
        <button
          className="chalk-btn"
          onClick={run("A day has passed. The sweep ran.", () => pretend.skip(1))}
        >
          Skip a day
        </button>
        <button className="chalk-btn lay" onClick={run("Replay reset.", () => resetReplay())}>
          Reset the replay
        </button>
      </div>
      {msg && (
        <p className="ok-line" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}
