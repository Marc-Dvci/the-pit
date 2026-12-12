import { useEffect, useRef, useState } from "react";
import type { Pit } from "../../app/pit";
import type { MarketCard } from "../../app/views";
import { formNote } from "../../core/scoring";
import { call, openBackOffice, openIssue } from "../api";
import { countdown, price, useSlip, useTick, type OddsFormat } from "../slip";
import { Book } from "./Book";
import { Celebrate, Toasts } from "./Celebrate";
import { DraftRoom } from "./DraftRoom";
import { AskTheRoom, OpenShop } from "./Opener";
import { Paper } from "./Paper";
import { SlipDock } from "./SlipDock";
import { Busy, Gap, KIND, Spark, ago, chips, useLive, when } from "./ui";

type FloorView = Awaited<ReturnType<Pit["floor"]>>;
type Tab = "books" | "paper" | "form" | "jobs" | "draft" | "ledger";

/** Remembers each book's last price and says which way it just moved, for a second and a half. */
function useFlashes(markets: MarketCard[] | undefined) {
  const last = useRef(new Map<string, number[]>());
  const [flash, setFlash] = useState<Record<string, ("up" | "down" | undefined)[]>>({});
  useEffect(() => {
    if (!markets) return;
    const next: Record<string, ("up" | "down" | undefined)[]> = {};
    let any = false;
    for (const m of markets) {
      const before = last.current.get(m.id);
      const now = m.outcomes.map((o) => o.percent);
      if (before) {
        const moves = now.map((p, i) =>
          p > before[i]! ? "up" : p < before[i]! ? "down" : undefined,
        );
        if (moves.some(Boolean)) {
          next[m.id] = moves;
          any = true;
        }
      }
      last.current.set(m.id, now);
    }
    if (!any) return;
    setFlash(next);
    const t = setTimeout(() => setFlash({}), 1600);
    return () => clearTimeout(t);
  }, [markets]);
  return flash;
}

export function Floor() {
  const { data, error, reload } = useLive<FloorView>(() => call<FloorView>("floor"));
  const slip = useSlip();
  const now = useTick();
  const [tab, setTab] = useState<Tab>("books");
  const [detail, setDetail] = useState<string | null>(null);
  const [worth, setWorth] = useState(false);
  const flash = useFlashes(data?.markets);

  useEffect(() => {
    data?.markets.forEach(slip.refresh);
  }, [data?.markets]);

  if (error)
    return (
      <p className="err-line shop" role="alert">
        {error}
      </p>
    );
  if (!data)
    return (
      <div className="shop">
        <Busy text="Opening the shop…" />
      </div>
    );

  const tabs: [Tab, string, number?][] = [
    ["books", "Today's books", data.markets.length],
    ["paper", "The Late Edition"],
    ["form", "The form guide"],
    [
      "jobs",
      "Jobs board",
      data.bounties.length + data.potatoes.filter((p) => p.status === "offered").length,
    ],
    ["draft", "Draft room"],
    ["ledger", "The books"],
  ];
  const tape = data.tape.slice(0, 18);
  const binary = data.markets.filter((m) => m.outcomes.length === 2);
  const nap = [...binary].sort((a, b) => Math.abs(b.inside.points) - Math.abs(a.inside.points))[0];
  const pips = data.myResults.slice(0, 5);
  const streak = (() => {
    let n = 0;
    for (const r of data.myResults) {
      if (r.result === "void") continue;
      if (r.result !== "won") break;
      n += 1;
    }
    return n;
  })();

  return (
    <div className="shop">
      <header className="sign">
        <div>
          <h1>THE PIT</h1>
          <div className="strap">Play money. Real deadlines. Licensed by nobody.</div>
        </div>
        <blockquote className="clive-says">
          <span className="who">Clive says</span>
          {data.clive}
        </blockquote>
        <div className="purse" aria-label={`Your chips: ${data.me.chips}`}>
          <div className="label">Your chips</div>
          <Counter value={data.me.pence} />
          <div
            className="pips"
            aria-label={pips.length ? `Last ${pips.length} results` : "No results yet"}
          >
            {pips.length === 0 && <span className="muted">no form yet</span>}
            {pips.map((r) => (
              <span key={r.marketId} className={`pip ${r.result}`} title={r.question}>
                {r.result === "won" ? "W" : r.result === "lost" ? "L" : "V"}
              </span>
            ))}
            {streak >= 2 && <span className="streak">{streak} in a row</span>}
          </div>
          <div className="who">
            {data.me.name} · next float in {countdown(data.me.nextFloatAt, now).text}
          </div>
          <button
            className="link-sm worth-btn"
            aria-expanded={worth}
            onClick={() => setWorth(!worth)}
          >
            What are these worth?
          </button>
          <Format value={slip.format} onChange={slip.setFormat} />
        </div>
      </header>
      {worth && <Worth onClose={() => setWorth(false)} />}
      {tape.length > 0 && (
        <div className="tape" aria-label="Latest trades">
          <div className="run">
            {[0, 1].map((copy) => (
              <span key={copy} aria-hidden={copy === 1}>
                {tape.map((t) => (
                  <span key={`${copy}-${t.id}`} className={`item ${t.kind}`}>
                    {t.insider && <span className="insider">INSIDER</span>}
                    {t.text}
                  </span>
                ))}
              </span>
            ))}
          </div>
        </div>
      )}
      {data.me.coolOffUntil && (
        <p className="on-break" role="status">
          You are on a break until {when(data.me.coolOffUntil)}. Betting is off; cashing out,
          bounties and the draft still work. The Pit is proud of you, in a reserved way.
        </p>
      )}
      {nap && tab === "books" && (
        <div className="nap">
          <span className="nap-tag">Clive's nap</span>
          <span className="nap-text">
            <strong>{nap.issueKey ?? nap.versionName}</strong>{" "}
            {nap.summary ? `· ${nap.summary} · ` : "· "}
            {nap.trades === 0 ? (
              <>
                Clive says {Math.round(nap.outcomes[0]!.house * 100)}%, and nobody has argued yet.
                He finds this unnerving.
              </>
            ) : (
              <>
                the room says {nap.outcomes[0]!.percent}%, Clive says{" "}
                {Math.round(nap.outcomes[0]!.house * 100)}%. One of them knows something.
              </>
            )}
            {data.commentary && (
              <span className="call">
                <span className="call-tag">The call</span> {data.commentary}
              </span>
            )}
          </span>
          <span className="prices">
            <PriceButton card={nap} i={0} flash={flash[nap.id]?.[0]} />
            <PriceButton card={nap} i={1} flash={flash[nap.id]?.[1]} />
          </span>
        </div>
      )}
      <nav className="tabs" role="tablist" aria-label="The Pit">
        {tabs.map(([key, label, n]) => (
          <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>
            {label}
            {n ? <span className="count">{n}</span> : null}
          </button>
        ))}
      </nav>

      {tab === "books" && (
        <div className="floor">
          <div>
            {data.markets.length === 0 ? (
              <div className="opening">
                <p className="empty">No books open. The room is quiet. Too quiet.</p>
                <p>
                  Pick a project and every open work item with a due date gets a book, with the
                  releases and the running sprint. Clive sets the opening prices from what your team
                  has finished before. He will try to be kind.
                </p>
                <OpenShop onOpened={() => void reload()} />
                <p className="muted">
                  Or{" "}
                  <button className="link-sm" onClick={() => void openBackOffice()}>
                    load the demo company
                  </button>{" "}
                  from the back office into an empty Scrum project, and the shop opens with ten days
                  of somebody else's trading behind it.
                </p>
              </div>
            ) : (
              <table className="board">
                <caption className="sr-only">
                  Open books, widest inside view first. Tap a price to add it to your slip.
                </caption>
                <thead>
                  <tr>
                    <th>Book</th>
                    <th>Back / lay</th>
                    <th>Clive</th>
                    <th>Inside view</th>
                    <th>Trend</th>
                  </tr>
                </thead>
                <tbody>
                  {data.markets.map((m) => {
                    const c = countdown(m.closesAt, now);
                    return (
                      <tr key={m.id} className="row">
                        <td className="question">
                          <div className="kind">
                            <span>
                              {KIND[m.kind]}
                              {m.issueKey && ` · ${m.issueKey}`}
                            </span>
                            {m.insiders > 0 && <span className="stamp">Insiders</span>}
                            <span className={`clock${c.urgent ? " urgent" : ""}`}>
                              {c.urgent ? `Last call ${c.text}` : `closes in ${c.text}`}
                            </span>
                          </div>
                          <button className="link" onClick={() => setDetail(m.id)}>
                            {m.question}
                          </button>
                          {m.summary && <div className="summary">{m.summary}</div>}
                        </td>
                        <td>
                          {m.outcomes.length === 2 ? (
                            <span className="prices">
                              <PriceButton card={m} i={0} flash={flash[m.id]?.[0]} />
                              <PriceButton card={m} i={1} flash={flash[m.id]?.[1]} />
                            </span>
                          ) : (
                            <span className="prices ranges-p">
                              {m.outcomes.map((o, i) => (
                                <PriceButton
                                  key={o.label}
                                  card={m}
                                  i={i}
                                  flash={flash[m.id]?.[i]}
                                  small
                                />
                              ))}
                            </span>
                          )}
                        </td>
                        <td className="clive">
                          {m.outcomes.length === 2 ? (
                            `${Math.round(m.outcomes[0]!.house * 100)}%`
                          ) : (
                            <button className="link-sm" onClick={() => setDetail(m.id)}>
                              see book
                            </button>
                          )}
                        </td>
                        <td>
                          <Gap card={m} wide />
                        </td>
                        <td>
                          <Spark
                            values={m.spark}
                            house={m.outcomes.length === 2 ? m.outcomes[0]!.house : undefined}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {data.markets.length > 0 && (
              <details className="opener">
                <summary>Open another book</summary>
                <h3>On a whole project</h3>
                <OpenShop onOpened={() => void reload()} />
                <h3>On anything JQL can answer</h3>
                <AskTheRoom onOpened={() => void reload()} />
              </details>
            )}
            {detail && (
              <div className="section" id="book-detail">
                <div className="actions" style={{ justifyContent: "space-between" }}>
                  <h2>The book</h2>
                  <button className="chalk-btn" onClick={() => setDetail(null)}>
                    Close
                  </button>
                </div>
                <Book marketId={detail} />
              </div>
            )}
          </div>
          <aside className="side">
            <SlipDock floor={data} reload={() => void reload()} />
            {data.accas.length > 0 && (
              <div>
                <h2>
                  Accas running<span className="hand">{data.accas.length}</span>
                </h2>
                {data.accas.map((a) => (
                  <div className="acca-pin" key={a.id}>
                    <strong>
                      {a.traderName}'s {a.name.toLowerCase()}
                    </strong>{" "}
                    at {a.odds}, {chips(a.pence)} to win {chips(a.returns)}
                    <ul className="legs">
                      {a.legs.map((l) => (
                        <li key={l.marketId} className={l.result}>
                          <span aria-label={l.result}>
                            {l.result === "won" ? "✓" : l.result === "lost" ? "✗" : "●"}
                          </span>{" "}
                          {l.question}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
            <div>
              <h2>
                Insider filings<span className="hand">{data.filings.length}</span>
              </h2>
              {data.filings.length === 0 && (
                <p className="muted">
                  Nobody with inside knowledge has traded. Suspicious in itself.
                </p>
              )}
              {data.filings.slice(0, 4).map((f) => (
                <div className="note-pin" key={f.id}>
                  <span className="filed">FILED{f.issueKey ? ` · ${f.issueKey}` : ""}</span>{" "}
                  {f.text.replace(/^INSIDER FILING\. /, "")}
                  <time dateTime={f.at}>{when(f.at)}</time>
                </div>
              ))}
            </div>
            <div>
              <h2>Results</h2>
              <ul className="results">
                {data.settled.length === 0 && <li className="muted">Nothing settled yet.</li>}
                {data.settled.slice(0, 6).map((m) => (
                  <li key={m.id}>
                    <span
                      className={m.status === "void" ? "lost" : m.winner === 0 ? "won" : "lost"}
                    >
                      {m.status === "void"
                        ? "VOID"
                        : m.outcomes[m.winner ?? 0]!.label.toUpperCase()}
                    </span>{" "}
                    {m.question}
                    <div className="muted">
                      {m.settleLine} Clive had{" "}
                      {m.outcomes[m.winner ?? 0]
                        ? Math.round(m.outcomes[m.winner ?? 0]!.house * 100)
                        : "–"}
                      %.
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
      )}

      {tab === "paper" && <Paper />}

      {tab === "form" && (
        <div className="section">
          {data.namingRights === data.me.id && <NameIt releases={data.markets} />}
          <h2>
            The form guide<span className="hand">ranked by calibration, not by luck</span>
          </h2>
          <table className="board form">
            <thead>
              <tr>
                <th>#</th>
                <th>Trader</th>
                <th>Settled</th>
                <th>Brier</th>
                <th>Won or lost</th>
                <th>Insider trades</th>
                <th>Form</th>
              </tr>
            </thead>
            <tbody>
              {data.form.map((r, i) => (
                <tr key={r.traderId} className="row">
                  <td className="odds" style={{ fontSize: 26 }}>
                    {i + 1}
                  </td>
                  <td>
                    {r.name}
                    {r.kind === "agent" && <span className="agent-tag">AGENT</span>}
                    {r.kind === "demo" && <span className="demo-tag">DEMO TEAM</span>}
                    {data.namingRights === r.traderId && (
                      <span className="crown">holds the naming rights</span>
                    )}
                  </td>
                  <td>{r.settled}</td>
                  <td>{r.brier === null ? "–" : r.brier.toFixed(3)}</td>
                  <td className={r.pnl >= 0 ? "won" : "lost"}>
                    {(r.pnl >= 0 ? "+" : "−") + chips(Math.abs(r.pnl))}
                  </td>
                  <td>{r.insiderTrades}</td>
                  <td className="muted">{formNote(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">
            Brier score: the squared distance between a trader's last price on a book and what
            happened. 0 is perfect; a coin scores 0.5. Agents trade from their own wallets and race
            on the same card. The best forecaster with three settled books names the next release.
          </p>
        </div>
      )}

      {tab === "jobs" && <Jobs data={data} reload={reload} />}
      {tab === "draft" && <DraftRoom projectKey={data.demoProject ?? ""} />}
      {tab === "ledger" && <Ledger />}

      <Responsible onBreak={Boolean(data.me.coolOffUntil)} reload={reload} />
      <Celebrate floor={data} reload={() => void reload()} />
      <Toasts />
    </div>
  );
}

/** The plain answer about the chips: where they come from, what a price pays, and what they buy. */
function Worth({ onClose }: { onClose: () => void }) {
  return (
    <section className="worth" aria-label="What chips are worth">
      <p>
        <strong>In money, nothing.</strong> They are free: 1,000 when you walk in, 500 more every
        Monday, 2,500 at most. Nobody can buy them, sell them or get a pint with them.
      </p>
      <p>
        <strong>On a bet, a price is a probability.</strong> At 25%, ten chips come back as 35 if it
        happens. Being right early pays best. Being right at the retro pays nothing.
      </p>
      <p>
        <strong>At work, they buy work.</strong> A bounty on the ticket nobody wants. A colleague to
        take one off your hands, if they accept. First pick of the next sprint, and a ban on the
        ticket you dread. The best forecaster names the next release, and that one cannot be bought.
      </p>
      <button className="chalk-btn" onClick={onClose}>
        Right you are
      </button>
    </section>
  );
}

/** Naming rights, for whoever heads the form guide: a real release, renamed in Jira. */
function NameIt({ releases }: { releases: MarketCard[] }) {
  const slip = useSlip();
  const open = releases.filter((m) => m.kind === "release" && m.versionId);
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const version = id || open[0]?.versionId || "";
  if (open.length === 0) return null;
  return (
    <div className="naming">
      <p>
        <strong>You hold the naming rights.</strong> Call the release what you like. It goes on the
        real release in Jira, so your mother may see it.
      </p>
      <div className="field">
        <label htmlFor="name-which">Release</label>
        <select id="name-which" value={version} onChange={(e) => setId(e.target.value)}>
          {open.map((m) => (
            <option key={m.versionId} value={m.versionId}>
              {m.versionName}
            </option>
          ))}
        </select>
        <label htmlFor="name-new">New name</label>
        <input
          id="name-new"
          value={name}
          maxLength={60}
          placeholder="2.8 (Character-building weather)"
          onChange={(e) => setName(e.target.value)}
        />
        <button
          className="chalk-btn solid"
          disabled={name.trim().length < 2}
          onClick={() =>
            void call<{ name: string }>("name-release", { versionId: version, name }).then(
              (r) => {
                slip.toast(`Jira now calls it ${r.name}. So does everyone else.`, "ok");
                setName("");
              },
              (e: Error) => slip.toast(e.message, "err"),
            )
          }
        >
          Name it
        </button>
      </div>
    </div>
  );
}

/** A price on the board: tap to put it on the slip, tap again to take it off. */
export function PriceButton({
  card,
  i,
  flash,
  small = false,
}: {
  card: MarketCard;
  i: number;
  flash?: "up" | "down";
  small?: boolean;
}) {
  const slip = useSlip();
  const o = card.outcomes[i]!;
  const on = slip.has(card.id, i);
  const binary = card.outcomes.length === 2;
  const role = binary ? (i === 0 ? "back" : "lay") : "back";
  const label = binary ? (i === 0 ? "Back" : "Lay") : o.label;
  const pct = binary && slip.format !== "percent";
  return (
    <button
      className={`price ${role}${on ? " on" : ""}${flash ? ` flash-${flash}` : ""}${small ? " small" : ""}`}
      aria-pressed={on}
      aria-label={`${label} ${price(o, slip.format)}${pct ? ` ${o.percent}%` : ""}, ${card.question}`}
      onClick={() => slip.toggle(card, i)}
    >
      <span className="p-label">{label}</span>{" "}
      <span className="p-odds">{price(o, slip.format)}</span>{" "}
      {pct && <span className="p-pct">{o.percent}%</span>}
      {flash && (
        <span className="p-arrow" aria-hidden="true">
          {flash === "up" ? "▲" : "▼"}
        </span>
      )}
    </button>
  );
}

/** The chip count rolls to its new value instead of jumping. */
function Counter({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const [dir, setDir] = useState<"up" | "down" | null>(null);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    setDir(value > start ? "up" : "down");
    const reduce =
      typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setShown(value);
      from.current = value;
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 700);
      setShown(Math.round(start + (value - start) * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(step);
      else {
        from.current = value;
        setTimeout(() => setDir(null), 600);
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <div className={`chips${dir ? ` roll-${dir}` : ""}`}>{chips(shown)}</div>;
}

function Format({ value, onChange }: { value: OddsFormat; onChange: (f: OddsFormat) => void }) {
  const opts: [OddsFormat, string, string][] = [
    ["fractional", "9/2", "Fractional odds"],
    ["decimal", "5.50", "Decimal odds"],
    ["percent", "18%", "Percentages"],
  ];
  return (
    <div className="format" role="radiogroup" aria-label="Show odds as">
      {opts.map(([f, sample, name]) => (
        <button
          key={f}
          role="radio"
          aria-checked={value === f}
          aria-label={name}
          onClick={() => onChange(f)}
        >
          {sample}
        </button>
      ))}
    </div>
  );
}

/** The small print every betting shop has, written by someone who means it. */
function Responsible({ onBreak, reload }: { onBreak: boolean; reload: () => Promise<void> }) {
  const slip = useSlip();
  const [asking, setAsking] = useState(false);
  async function take(hours: number) {
    try {
      const r = await call<{ line: string }>("cool-off", { hours });
      slip.toast(r.line, "ok");
      setAsking(false);
      await reload();
    } catch (e) {
      slip.toast((e as Error).message, "err");
    }
  }
  return (
    <footer className="responsible">
      <div>
        <strong>When the sprint stops, stop.</strong> Chips are play money: they cannot be bought,
        sold or turned into anything but first pick of the work. If you catch yourself checking the
        odds on your own ticket at two in the morning, that is called caring about your job, and it
        is also a sign to log off.{" "}
        <button className="link-sm back-office" onClick={() => void openBackOffice()}>
          Back office
        </button>
      </div>
      {!onBreak &&
        (asking ? (
          <div className="break-opts" role="group" aria-label="Take a break">
            <button onClick={() => void take(1)}>An hour</button>
            <button onClick={() => void take(24)}>A day</button>
            <button onClick={() => void take(168)}>Until the retro (a week)</button>
            <button className="muted-btn" onClick={() => setAsking(false)}>
              Never mind
            </button>
          </div>
        ) : (
          <button className="break-btn" onClick={() => setAsking(true)}>
            Take a break
          </button>
        ))}
    </footer>
  );
}

function Jobs({ data, reload }: { data: FloorView; reload: () => Promise<void> }) {
  const slip = useSlip();
  async function act(method: string, args: Record<string, unknown>, ok: string) {
    try {
      await call(method, args);
      slip.toast(ok, "ok");
      await reload();
    } catch (e) {
      slip.toast((e as Error).message, "err");
    }
  }
  const mine = data.me.id;
  return (
    <div className="floor">
      <div className="section" style={{ marginTop: 0 }}>
        <h2>
          Wanted<span className="hand">bounties, sweetened daily by the house</span>
        </h2>
        {data.bounties.length === 0 && (
          <p className="muted">No bounties. Everybody is happy with their work, apparently.</p>
        )}
        <table className="board">
          <tbody>
            {data.bounties.map((b) => (
              <tr key={b.id} className="row">
                <td className="question">
                  <div className="kind">
                    {b.issueKey} · posted by {b.sponsorName} {ago(b.postedAt)}
                  </div>
                  <button className="link" onClick={() => void openIssue(b.issueKey)}>
                    {b.issueSummary}
                  </button>
                </td>
                <td className="odds">{chips(b.total)}</td>
                <td className="muted">chips, rising 5% a day</td>
                <td>
                  <div className="actions">
                    {b.sponsorId === mine ? (
                      <button
                        className="chalk-btn"
                        onClick={() =>
                          act(
                            "withdraw-bounty",
                            { id: b.id },
                            "Bounty withdrawn. Your chips are back.",
                          )
                        }
                      >
                        Withdraw
                      </button>
                    ) : (
                      <button
                        className="chalk-btn solid"
                        onClick={() =>
                          act(
                            "take-bounty",
                            { id: b.id },
                            `${b.issueKey} is yours. Finish it and the bounty pays out.`,
                          )
                        }
                      >
                        Take it
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <aside className="side">
        <div>
          <h2>
            Hot potatoes<span className="hand">nobody is forced. Everybody is asked nicely.</span>
          </h2>
          {data.potatoes.length === 0 && <p className="muted">No potatoes in the air.</p>}
          {data.potatoes.map((p) => (
            <div key={p.id} className="note-pin">
              <span className="filed">
                {p.status === "offered" ? `ROUND ${p.round} OF 3` : p.status.toUpperCase()}
              </span>{" "}
              {p.fromName} → {p.toName}: <strong>{p.issueKey}</strong> {p.issueSummary}. Fee{" "}
              {chips(p.fee)} chips.
              <div className="pin-note">{p.history.at(-1)?.event}</div>
              {p.status === "offered" && p.toId === mine && (
                <div className="pin-btns">
                  <button
                    className="chalk-btn ink"
                    onClick={() =>
                      act(
                        "accept-potato",
                        { id: p.id },
                        `You took ${p.issueKey} and ${chips(p.fee)} chips. Character, built.`,
                      )
                    }
                  >
                    Accept, keep {chips(p.fee)}
                  </button>
                  <button
                    className="chalk-btn ink-red"
                    onClick={() =>
                      act("bounce-potato", { id: p.id }, "Sent back, at double. Bold.")
                    }
                  >
                    Send back, pay {chips(p.fee * 2)}
                  </button>
                </div>
              )}
              {p.status === "offered" && <time>answer by {when(p.expiresAt)}</time>}
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}

type Audit = Awaited<ReturnType<Pit["audit"]>>;

function Ledger() {
  const [audit, setAudit] = useState<Audit | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="section">
      <h2>
        The books<span className="hand">double-entry, to the penny</span>
      </h2>
      <p className="muted">
        Every chip that moves is one ledger entry with two accounts. Floats come from the treasury,
        stakes go to the house, payouts and accumulator wins come back. Rebuild every wallet from
        the journal and the whole lot must sum to zero.
      </p>
      <button
        className="chalk-btn solid"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setAudit(await call<Audit>("audit"));
          setBusy(false);
        }}
      >
        {busy ? "Counting…" : "Audit the books"}
      </button>
      {audit && (
        <div style={{ marginTop: 14 }}>
          <p className="empty" style={{ color: audit.balanced ? "var(--mint)" : "var(--red)" }}>
            {audit.line}
          </p>
          <p className="muted">
            {audit.entries} entries · {audit.wallets} wallets · trial balance {audit.total} ·
            mismatches {audit.mismatches.length}
          </p>
        </div>
      )}
    </div>
  );
}
