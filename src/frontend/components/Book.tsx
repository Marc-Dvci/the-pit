import { useState } from "react";
import type { Pit } from "../../app/pit";
import type { Person } from "../../app/ports";
import { call } from "../api";
import { countdown, price, useSlip, useTick } from "../slip";
import { Chart } from "./Chart";
import { Busy, Gap, KIND, ago, chips, useLive, when } from "./ui";

type View = Awaited<ReturnType<Pit["market"]>>;

/** One book in full: the price, Clive's line, the inside view, the chart, filings, and the things chips buy here. */
export function Book({ issueKey, marketId }: { issueKey?: string; marketId?: string }) {
  const { data, error, reload } = useLive<View>(
    () => call<View>("market", { issueKey, marketId }, issueKey),
    [issueKey, marketId],
  );
  const slip = useSlip();
  const now = useTick();
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function act(method: string, args: Record<string, unknown>, ok: (r: unknown) => string) {
    setErr(null);
    setMsg(null);
    try {
      const r = await call(method, args, issueKey);
      setMsg(ok(r));
      await reload();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  if (error)
    return (
      <p className="err-line" role="alert">
        {error}
      </p>
    );
  if (!data) return <Busy />;
  const m = data.market;

  if (!m)
    return (
      <div>
        <p className="empty">No book on {data.issue?.key ?? "this"} yet.</p>
        {data.canOpen ? (
          <button
            className="chalk-btn solid"
            onClick={() =>
              act(
                "open-due",
                { issueKey: data.issue!.key },
                () => "Book open. Clive has set the opening line.",
              )
            }
          >
            Open a book on the due date
          </button>
        ) : (
          <p className="muted">
            {data.issue?.done
              ? "It is done. The Pit does not bet on history."
              : "Give it a due date and The Pit will take an interest."}
          </p>
        )}
        <Extras data={data} issueKey={issueKey} act={act} />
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

  const binary = m.outcomes.length === 2;
  const yes = m.outcomes[0]!;
  const open = m.status === "open";
  const ew = m.earlyWarning;
  const room = yes.p;
  const house = yes.house;
  const clock = countdown(m.closesAt, now);
  return (
    <div>
      <div className="kind">
        {KIND[m.kind]} ·{" "}
        {open
          ? `closes ${when(m.closesAt)}`
          : m.status === "void"
            ? "void"
            : `settled ${m.settledAt ? ago(m.settledAt) : ""}`}
        {open && clock.urgent && <span className="clock urgent">Last call {clock.text}</span>}
        {m.demo && <span className="demo-tag">DEMO COMPANY</span>}
      </div>
      <div className="question" style={{ fontSize: 19, marginTop: 4 }}>
        {m.question}
      </div>
      {m.summary && <div className="summary">{m.summary}</div>}
      {m.call && (
        <p className="call">
          <span className="call-tag">The call</span> {m.call}
        </p>
      )}

      {binary ? (
        <div className="big">
          <div>
            <div className="label">The room</div>
            <div className="price">{yes.odds}</div>
            <div className="pct">{yes.percent}%</div>
          </div>
          <div>
            <div className="label">Clive, the house quant</div>
            <div className="house">{Math.round(house * 100)}%</div>
          </div>
          <div>
            <div className="label">Inside view</div>
            <Gap card={m} />
          </div>
        </div>
      ) : (
        <table className="board" style={{ marginTop: 10 }}>
          <thead>
            <tr>
              <th>Range</th>
              <th>Odds</th>
              <th>Room</th>
              <th>Clive</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {m.outcomes.map((o, i) => (
              <tr key={o.label} className="row">
                <td>{o.label}</td>
                <td className="odds" style={{ fontSize: 26 }}>
                  {o.odds}
                </td>
                <td>{o.percent}%</td>
                <td className="clive">{Math.round(o.house * 100)}%</td>
                <td>
                  {open && !m.lockedOut && (
                    <button
                      className={`chalk-btn back${slip.has(m.id, i) ? " on" : ""}`}
                      aria-pressed={slip.has(m.id, i)}
                      onClick={() => slip.toggle(m, i)}
                    >
                      {slip.has(m.id, i) ? "On the slip" : "Back"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {binary && (
        <div className="track" aria-hidden="true">
          <span
            className="span"
            style={{
              left: `${Math.min(room, house) * 100}%`,
              width: `${Math.abs(room - house) * 100}%`,
            }}
          />
          <span className="mark room" style={{ left: `${room * 100}%` }}>
            ROOM
            <i />
          </span>
          <span className="mark house" style={{ left: `${house * 100}%` }}>
            CLIVE
            <i />
          </span>
        </div>
      )}
      <p className="muted" style={{ marginTop: 16 }}>
        {m.inside.line} <em>{m.houseNote}</em>
      </p>

      {(ew || m.untold) && (
        <div className="warning" role="note">
          {ew?.days != null && ew.days > 0 ? (
            <>
              <strong>{ew.days.toLocaleString("en-GB")} days early.</strong> The room fell below
              evens on {when(ew.fellAt)}. Jira flagged it on {when(ew.flaggedAt!)}.
            </>
          ) : ew?.flaggedAt ? (
            <>The room fell below evens on {when(ew.fellAt)}, after Jira flagged it.</>
          ) : ew ? (
            <>
              <strong>Below evens since {when(ew.fellAt)}.</strong>{" "}
            </>
          ) : (
            <>
              <strong>The room has its doubts.</strong>{" "}
            </>
          )}
          {m.untold && (
            <>
              Jira has not been told.{" "}
              <button
                className="chalk-btn"
                onClick={() =>
                  act(
                    "raise-flag",
                    { issueKey: data.issue!.key },
                    () => "Flagged in Jira, with the odds in a comment.",
                  )
                }
              >
                Flag it in Jira
              </button>
            </>
          )}
        </div>
      )}

      {binary && (
        <Chart history={m.history} house={house} flaggedAt={ew?.flaggedAt} filings={m.filings} />
      )}
      {binary && (
        <div className="legend">
          <span>The room</span>
          <span className="h">Clive's line</span>
          {ew?.flaggedAt && <span className="f">Jira's flag</span>}
          <span className="i">insider filing</span>
        </div>
      )}

      {!open && <p className="empty">{m.settleLine}</p>}

      {open && binary && (
        <div className="actions" style={{ justifyContent: "flex-start", marginTop: 14 }}>
          {m.lockedOut ? (
            <p className="muted">
              You are working this incident, so you may not bet on it. Fix it instead.
            </p>
          ) : (
            <>
              <button
                className={`price back wide${slip.has(m.id, 0) ? " on" : ""}`}
                aria-pressed={slip.has(m.id, 0)}
                onClick={() => slip.toggle(m, 0)}
              >
                <span className="p-label">Back it</span>
                <span className="p-odds">{price(yes, slip.format)}</span>
                {slip.format !== "percent" && <span className="p-pct">{yes.percent}%</span>}
              </button>
              <button
                className={`price lay wide${slip.has(m.id, 1) ? " on" : ""}`}
                aria-pressed={slip.has(m.id, 1)}
                onClick={() => slip.toggle(m, 1)}
              >
                <span className="p-label">Lay it</span>
                <span className="p-odds">{price(m.outcomes[1]!, slip.format)}</span>
                {slip.format !== "percent" && (
                  <span className="p-pct">{m.outcomes[1]!.percent}%</span>
                )}
              </button>
            </>
          )}
        </div>
      )}
      {m.insider && open && (
        <p className="muted">
          You are {m.role} here, so your trades on this book are filed on the work item. Think of it
          as a status report that cost you something.
        </p>
      )}

      {m.position && (
        <div className="position">
          You hold{" "}
          {m.position.shares
            .map((s, i) =>
              s > 0.005
                ? `${s.toFixed(1)} "${m.outcomes[i]!.label}" shares (pays ${chips(m.position!.returns[i]!)} chips)`
                : null,
            )
            .filter(Boolean)
            .join(", ") || "nothing now"}
          . Staked {chips(m.position.staked)}.{" "}
          {open && m.position.cashValue > 0 && (
            <>
              Cash out now for <strong>{chips(m.position.cashValue)} chips</strong>{" "}
              <button
                className="chalk-btn"
                onClick={() =>
                  act(
                    "cash-out",
                    { marketId: m.id },
                    (r) => `Cashed out for ${(r as { chips: number }).chips} chips.`,
                  )
                }
              >
                Cash out
              </button>
            </>
          )}
        </div>
      )}

      {m.filings.length > 0 && (
        <div className="section">
          <h2>
            Insider filings<span className="hand">{m.filings.length}</span>
          </h2>
          {m.filings.map((f) => (
            <div className="note-pin" key={f.id}>
              <span className="filed">FILED</span> {f.text.replace(/^INSIDER FILING\. /, "")}
              <time dateTime={f.at}>{when(f.at)}</time>
            </div>
          ))}
        </div>
      )}

      {m.tape.length > 0 && (
        <div className="section">
          <h2>The tape</h2>
          <div
            className="log"
            tabIndex={0}
            role="region"
            aria-label="The tape: every trade on this book"
          >
            {m.tape.map((t) => (
              <div key={t.id}>
                {t.text} <span className="muted">· {ago(t.at)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <Extras data={data} issueKey={issueKey} act={act} />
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

/** Bounties and hot potatoes for the work item this book is on. */
function Extras({
  data,
  issueKey,
  act,
}: {
  data: View;
  issueKey?: string;
  act: (method: string, args: Record<string, unknown>, ok: (r: unknown) => string) => Promise<void>;
}) {
  const [bounty, setBounty] = useState(30);
  const [fee, setFee] = useState(20);
  const [query, setQuery] = useState("");
  const [people, setPeople] = useState<Person[]>([]);
  const [to, setTo] = useState<string>("");
  const issue = data.issue;
  if (!issue || issue.done) return null;
  return (
    <div className="section">
      <h2>What chips buy here</h2>
      {data.bounty ? (
        <p>
          <strong
            className="hand"
            style={{ fontFamily: "var(--hand)", fontSize: 22, color: "var(--gold)" }}
          >
            Bounty: {chips(data.bounty.total)} chips
          </strong>{" "}
          from {data.bounty.sponsorName}, sweetened by the house {chips(data.bounty.sweetened)} so
          far. Whoever is assigned when this reaches Done collects.
          {!issue.youAreAssignee && (
            <>
              {" "}
              <button
                className="chalk-btn"
                onClick={() =>
                  act(
                    "take-bounty",
                    { id: data.bounty!.id },
                    () => `Assigned to you. Finish it and the bounty is yours.`,
                  )
                }
              >
                Take it
              </button>
            </>
          )}
        </p>
      ) : (
        <div className="field">
          <label htmlFor="bounty">Put a bounty on it</label>
          <input
            id="bounty"
            type="number"
            min={10}
            max={300}
            value={bounty}
            onChange={(e) => setBounty(Number(e.target.value))}
          />
          <button
            className="chalk-btn"
            onClick={() =>
              act(
                "post-bounty",
                { issueKey: issue.key, chips: bounty },
                () => `Bounty posted. The house adds 5% a day until someone takes it.`,
              )
            }
          >
            Post bounty
          </button>
        </div>
      )}
      {issue.youAreAssignee && (
        <div className="field">
          <label htmlFor="who">Pass this potato to</label>
          <input
            id="who"
            placeholder="Name"
            value={query}
            onChange={async (e) => {
              setQuery(e.target.value);
              if (e.target.value.length >= 2)
                setPeople(
                  await call<Person[]>(
                    "people",
                    { issueKey: issue.key, query: e.target.value },
                    issueKey,
                  ).catch(() => []),
                );
            }}
          />
          <select aria-label="Colleague" value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">Pick a colleague</option>
            {people.map((p) => (
              <option key={p.accountId} value={p.accountId}>
                {p.displayName}
              </option>
            ))}
          </select>
          <label htmlFor="fee">with</label>
          <input
            id="fee"
            type="number"
            min={5}
            max={200}
            value={fee}
            onChange={(e) => setFee(Number(e.target.value))}
          />
          <span className="muted">chips attached</span>
          <button
            className="chalk-btn"
            disabled={!to}
            onClick={() =>
              act(
                "pass-potato",
                { issueKey: issue.key, toAccountId: to, chips: fee },
                () =>
                  "Potato in the air. They have 24 hours to accept it or send it back at double.",
              )
            }
          >
            Pass it
          </button>
        </div>
      )}
    </div>
  );
}
