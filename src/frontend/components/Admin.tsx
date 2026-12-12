import { useState } from "react";
import type { Settings } from "../../app/ports";
import { call, isForge } from "../api";
import { OpenShop } from "./Opener";
import { Busy, useLive } from "./ui";

type Status = {
  state: { step: number; projectKey: string; loadedAt?: string } | null;
  steps: readonly string[];
  /** Books the team has open on its own projects. */
  own: number;
};

/** Get started: load the demo company, choose where books open by themselves, run the sweep. */
export function Admin() {
  const { data: settings, reload } = useLive<Settings>(() => call<Settings>("settings"));
  const { data: status, reload: reloadStatus } = useLive<Status>(() => call<Status>("demo-status"));
  const [project, setProject] = useState("");
  const [running, setRunning] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [auto, setAuto] = useState<string | null>(null);
  const [zombie, setZombie] = useState<string | null>(null);
  const [shutting, setShutting] = useState<"no" | "sure" | "busy">("no");

  async function shut() {
    setShutting("busy");
    setErr(null);
    try {
      while (!(await call<{ finished: boolean }>("clear-shop")).finished);
      setMsg("The shop is empty. You could hear a chip drop, if there were any.");
      await reload();
      await reloadStatus();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setShutting("no");
    }
  }

  async function loadDemo() {
    setErr(null);
    setMsg(null);
    try {
      const start = await call<{ step: number }>("demo-start", {
        projectKey: project || status?.state?.projectKey || "",
      });
      let step = start.step;
      const steps = status?.steps ?? [];
      while (step < steps.length) {
        setRunning(steps[step] ?? "Working");
        const s = await call<{ step: number }>("demo-step");
        step = s.step;
      }
      setRunning(null);
      setMsg(
        "The demo company is open for business. Head to The Pit in the Apps menu, or open the payment retries bug.",
      );
      await reload();
      await reloadStatus();
    } catch (e) {
      setRunning(null);
      setErr((e as Error).message);
    }
  }

  if (!settings || !status)
    return (
      <div className="shop">
        <Busy />
      </div>
    );
  return (
    <div className="shop">
      <header className="sign">
        <div>
          <h1>THE PIT</h1>
          <div className="strap">Back office. Mind the cables.</div>
        </div>
      </header>

      <div className="section">
        <h2>
          Your own work<span className="hand">the reason anyone is here</span>
        </h2>
        <p>
          Every open work item with a due date gets a book, with the next dated releases and the
          running sprint. Work in the sprint with no date of its own closes when the sprint does.
          New work joins as it is dated.
        </p>
        <OpenShop onOpened={() => void reload()} />
      </div>

      <div className="section">
        <h2>
          The demo company<span className="hand">Brolly: umbrellas, delivered before it rains</span>
        </h2>
        <p>
          Writes a release, two sprints and eighteen work items into a Scrum project, then replays
          ten days of trading by a demo team of four through the real market maker and ledger. Run
          it again to restore the scene on the same work items.
        </p>
        {isForge && (
          <div className="field">
            <label htmlFor="proj">Scrum project key</label>
            <input
              id="proj"
              value={project}
              placeholder={status.state?.projectKey ?? "BRL"}
              onChange={(e) => setProject(e.target.value.toUpperCase())}
            />
            <button className="chalk-btn solid" disabled={Boolean(running)} onClick={loadDemo}>
              {status.state?.loadedAt ? "Reload the demo" : "Load the demo company"}
            </button>
          </div>
        )}
        {status.own > 0 && (
          <p className="muted">
            This starts the shop afresh: the {status.own} {status.own === 1 ? "book" : "books"} on
            your own work, and everybody's chips, go with it. Jira keeps its tickets.
          </p>
        )}
        {status.state?.loadedAt && <p className="muted">Loaded into {status.state.projectKey}.</p>}
        {running && (
          <p className="empty" role="status">
            {running}…
          </p>
        )}
      </div>

      <div className="section">
        <h2>House rules</h2>
        <div className="field">
          <label htmlFor="auto">Keep opening books on new dated work in projects</label>
          <input
            id="auto"
            value={auto ?? settings.autoProjects.join(", ")}
            onChange={(e) => setAuto(e.target.value)}
            placeholder="BRL, OPS"
          />
        </div>
        <div className="field">
          <label htmlFor="zombie">Run the zombie sweep in projects</label>
          <input
            id="zombie"
            value={zombie ?? settings.zombieProjects.join(", ")}
            onChange={(e) => setZombie(e.target.value)}
            placeholder="BRL"
          />
        </div>
        <div className="field">
          <label>
            <input
              type="checkbox"
              checked={settings.flash}
              onChange={async (e) => {
                await call("save-settings", { flash: e.target.checked });
                await reload();
              }}
            />{" "}
            Open a flash book when an incident is raised (issue type Incident, or the label
            incident)
          </label>
        </div>
        <button
          className="chalk-btn"
          onClick={async () => {
            const split = (s: string | null, fallback: string[]) =>
              s === null ? fallback : s.split(/[,\s]+/).filter(Boolean);
            await call("save-settings", {
              autoProjects: split(auto, settings.autoProjects),
              zombieProjects: split(zombie, settings.zombieProjects),
            });
            setAuto(null);
            setZombie(null);
            await reload();
            setMsg("House rules saved.");
          }}
        >
          Save house rules
        </button>
        <button
          className="chalk-btn"
          style={{ marginLeft: 8 }}
          onClick={async () => {
            const r = await call<Record<string, number>>("sweep");
            setMsg(
              `Sweep done: ${r.settled} settled, ${r.sweetened} bounties sweetened, ${r.expired} potatoes gone cold, ${r.zombies} zombies flagged, ${r.opened} zombie watches opened.`,
            );
          }}
        >
          Run the hourly sweep now
        </button>
      </div>

      {isForge && (
        <div className="section">
          <h2>Shut the shop</h2>
          <p className="muted">
            Clears every book, wallet and house rule, the demo team included, and rubs the odds off
            the work items. Jira keeps its tickets.
          </p>
          {shutting === "sure" ? (
            <div className="actions" style={{ justifyContent: "flex-start" }}>
              <button className="chalk-btn lay" onClick={() => void shut()}>
                Yes, every chip
              </button>
              <button className="chalk-btn" onClick={() => setShutting("no")}>
                Never mind
              </button>
            </div>
          ) : (
            <button
              className="chalk-btn"
              disabled={shutting === "busy"}
              onClick={() => setShutting("sure")}
            >
              {shutting === "busy" ? "Sweeping up…" : "Shut the shop"}
            </button>
          )}
        </div>
      )}
      {msg && (
        <p className="ok-line" role="status">
          {msg}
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
