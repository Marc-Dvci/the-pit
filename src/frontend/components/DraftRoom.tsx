import { useState } from "react";
import type { Draft } from "../../core/draft";
import { call } from "../api";
import { Busy, chips, useLive } from "./ui";

/** Sprint planning as a draft: sealed bids for order, one ban each, then picks in snake order. */
export function DraftRoom({ projectKey: initial }: { projectKey: string }) {
  const [projectKey, setProjectKey] = useState(initial);
  const [typed, setTyped] = useState("");
  const [bid, setBid] = useState(30);
  const [err, setErr] = useState<string | null>(null);
  const {
    data: draft,
    reload,
    setData,
  } = useLive<Draft | null>(
    () => (projectKey ? call<Draft | null>("draft", { projectKey }) : Promise.resolve(null)),
    [projectKey],
  );
  const [me, setMe] = useState<string | null>(null);
  useLive(async () => {
    const f = await call<{ me: { id: string } }>("floor");
    setMe(f.me.id);
    return f.me.id;
  });

  async function act(method: string, args: Record<string, unknown> = {}) {
    setErr(null);
    try {
      const d = await call<Draft>(method, { projectKey, ...args });
      setData(d);
      await reload();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  if (!projectKey)
    return (
      <div className="section">
        <h2>
          Draft room<span className="hand">sprint planning, with a pick and ban</span>
        </h2>
        <form
          className="field"
          onSubmit={(e) => {
            e.preventDefault();
            setProjectKey(typed.trim().toUpperCase());
          }}
        >
          <label htmlFor="dp">Project key</label>
          <input
            id="dp"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="OPS"
          />
          <button className="chalk-btn solid" disabled={!typed.trim()}>
            To the draft room
          </button>
        </form>
      </div>
    );
  if (draft === null && !err)
    return (
      <div className="section">
        <h2>
          Draft room<span className="hand">sprint planning, with a pick and ban</span>
        </h2>
        <p>
          The next sprint's unassigned tickets go into a pool. Everyone makes a sealed bid in chips
          for draft order (the house keeps every bid). Each entrant may ban one ticket for{" "}
          {chips(2500)} chips: banned tickets go to whoever opened the draft, who has been told it
          builds character. Then everyone picks, in snake order, and The Pit assigns the picks in
          Jira.
        </p>
        <button className="chalk-btn solid" onClick={() => act("open-draft")}>
          Open the draft for {projectKey}
        </button>
        {err && (
          <p className="err-line" role="alert">
            {err}
          </p>
        )}
      </div>
    );
  if (!draft) return <Busy />;

  const turn = draft.order[draft.turn];
  const myTurn = turn === me;
  const name = (id?: string) => draft.entrants.find((e) => e.id === id)?.name ?? "";
  const open = draft.pool.filter((t) => !t.bannedBy && !t.pickedBy);
  return (
    <div className="floor">
      <div className="section" style={{ marginTop: 0 }}>
        <h2>
          {draft.title}
          <span className="hand">
            {draft.phase === "bids" && "sealed bids"}
            {draft.phase === "bans" && `bans · ${myTurn ? "your turn" : `${name(turn)} to ban`}`}
            {draft.phase === "picks" &&
              `picks · ${myTurn ? "your pick" : `${name(turn)} on the clock`}`}
            {draft.phase === "done" && "done"}
          </span>
        </h2>
        {draft.phase === "bids" && (
          <>
            <table className="board">
              <tbody>
                {draft.entrants.map((e) => (
                  <tr key={e.id} className="row">
                    <td>
                      {e.name}
                      {e.kind === "demo" && <span className="demo-tag">DEMO TEAM</span>}
                    </td>
                    <td className="muted">
                      {e.id === me ? `your bid: ${chips(e.bid)} chips` : "sealed bid"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="field">
              <label htmlFor="bid">Your sealed bid</label>
              <input
                id="bid"
                type="number"
                min={0}
                max={100}
                value={bid}
                onChange={(e) => setBid(Number(e.target.value))}
              />
              <button className="chalk-btn" onClick={() => act("join-draft", { chips: bid })}>
                Bid
              </button>
              {draft.hostId === me && (
                <button className="chalk-btn solid" onClick={() => act("start-draft")}>
                  Open the bids and start
                </button>
              )}
            </div>
          </>
        )}
        {draft.phase !== "bids" && (
          <table className="board">
            <thead>
              <tr>
                <th>Ticket</th>
                <th>Points</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {draft.pool.map((t) => (
                <tr key={t.key} className="row">
                  <td className="question">
                    <div className="kind">{t.key}</div>
                    {t.summary}
                  </td>
                  <td className="odds" style={{ fontSize: 24 }}>
                    {t.points ?? "–"}
                  </td>
                  <td>
                    {t.pickedBy ? (
                      <span className="won">PICKED BY {name(t.pickedBy).toUpperCase()}</span>
                    ) : t.bannedBy ? (
                      <span className="lost">BANNED BY {name(t.bannedBy).toUpperCase()}</span>
                    ) : (
                      <span className="muted">available</span>
                    )}
                  </td>
                  <td>
                    {myTurn && !t.pickedBy && !t.bannedBy && draft.phase === "bans" && (
                      <button
                        className="chalk-btn lay"
                        onClick={() => act("draft-ban", { issueKey: t.key })}
                      >
                        Ban · {chips(2500)}
                      </button>
                    )}
                    {myTurn && !t.pickedBy && !t.bannedBy && draft.phase === "picks" && (
                      <button
                        className="chalk-btn back"
                        onClick={() => act("draft-pick", { issueKey: t.key })}
                      >
                        Pick
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {myTurn && draft.phase === "bans" && (
          <button
            className="chalk-btn"
            style={{ marginTop: 10 }}
            onClick={() => act("draft-ban", { issueKey: null })}
          >
            Ban nothing
          </button>
        )}
        {draft.phase === "done" && open.length === 0 && (
          <button className="chalk-btn" style={{ marginTop: 10 }} onClick={() => act("open-draft")}>
            Open a new draft
          </button>
        )}
        {err && (
          <p className="err-line" role="alert">
            {err}
          </p>
        )}
      </div>
      <aside className="side">
        <div>
          <h2>Draft log</h2>
          <div className="log" aria-live="polite">
            {[...draft.log].reverse().map((l, i) => (
              <div key={`${l.at}-${i}`}>{l.text}</div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}
