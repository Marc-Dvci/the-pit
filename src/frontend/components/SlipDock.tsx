import { useEffect, useRef, useState } from "react";
import type { AccaView, Pit, RoomAnswer } from "../../app/pit";
import type { MarketCard } from "../../app/views";
import type { Quote } from "../../core/trade";
import { call } from "../api";
import { useSlip, type Selection } from "../slip";
import { chips } from "./ui";

type FloorView = Awaited<ReturnType<Pit["floor"]>>;
type Placed = Awaited<ReturnType<Pit["bet"]>>;
type AccaQuote = Awaited<ReturnType<Pit["quoteAcca"]>>;
type Receipt = {
  lines: {
    title: string;
    detail: string;
    odds: string;
    stake: number;
    returns: number;
    filed: string | null;
  }[];
  answers: RoomAnswer[];
  chipsLeft: string;
};

const QUICK = [10, 25, 50, 100];
const ACCA_QUICK = [5, 10, 25, 50];

/** The bet slip, docked beside the board or opened as a sheet over a work item: singles, accumulators, and your bets. */
export function SlipDock({
  floor,
  reload,
  sheet = false,
}: {
  floor?: FloorView | null;
  reload?: () => void;
  sheet?: boolean;
}) {
  const slip = useSlip();
  const [tab, setTab] = useState<"slip" | "mine">("slip");
  const [mode, setMode] = useState<"singles" | "acca">("singles");
  const [stakes, setStakes] = useState<Record<string, number>>({});
  const [accaStake, setAccaStake] = useState(10);
  const [quotes, setQuotes] = useState<Record<string, Quote | string>>({});
  const [acca, setAcca] = useState<AccaQuote | string | null>(null);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [mine, setMine] = useState<FloorView | null>(null);
  const sels = slip.selections;
  const books = new Set(sels.map((s) => s.marketId)).size;
  const canAcca = sels.length >= 2 && books === sels.length;
  const accaMode = mode === "acca" && canAcca;
  const stakeOf = (s: Selection) => stakes[s.marketId] ?? slip.stake;

  useEffect(() => {
    if (!canAcca && mode === "acca") setMode("singles");
  }, [canAcca, mode]);

  // Quote every single, and the accumulator, as stakes change.
  const key = JSON.stringify([
    sels.map((s) => [s.marketId, s.outcome, s.p]),
    stakes,
    slip.stake,
    accaStake,
    accaMode,
  ]);
  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      if (accaMode) {
        const q = await call<AccaQuote>("quote-acca", {
          legs: sels.map((s) => ({ marketId: s.marketId, outcome: s.outcome })),
          chips: accaStake,
        }).catch((e: Error) => e.message);
        if (live) setAcca(q);
        return;
      }
      const out: Record<string, Quote | string> = {};
      await Promise.all(
        sels.map(async (s) => {
          const n = stakeOf(s);
          if (!(n >= 1)) return;
          out[s.marketId] = await call<Quote>(
            "quote",
            { marketId: s.marketId, side: s.side, outcome: s.outcome, chips: n },
            s.issueKey,
          ).catch((e: Error) => e.message);
        }),
      );
      if (live) setQuotes(out);
    }, 180);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [key]);

  const myView = floor ?? mine;
  useEffect(() => {
    if (tab === "mine" && !floor)
      void call<FloorView>("floor")
        .then(setMine)
        .catch(() => undefined);
  }, [tab, floor]);

  const total = accaMode ? accaStake : sels.reduce((s, x) => s + (stakeOf(x) || 0), 0);
  const potential = accaMode
    ? typeof acca === "object" && acca
      ? acca.returnsChips
      : 0
    : sels.reduce((s, x) => {
        const q = quotes[x.marketId];
        return s + (q && typeof q === "object" ? q.returns / 100 : 0);
      }, 0);

  async function refreshMoved(marketId: string, issueKey?: string) {
    const v = await call<{ market: MarketCard | null }>("market", { marketId }, issueKey).catch(
      () => null,
    );
    if (v?.market) slip.refresh(v.market);
  }

  async function place() {
    if (busy || sels.length === 0) return;
    setBusy(true);
    setErr(null);
    const lines: Receipt["lines"] = [];
    const answers: RoomAnswer[] = [];
    let left = "";
    try {
      if (accaMode) {
        const seen = typeof acca === "object" && acca ? acca.decimal : undefined;
        const r = await call<{ acca: AccaView; me: { chips: string } }>("acca", {
          legs: sels.map((s) => ({ marketId: s.marketId, outcome: s.outcome })),
          chips: accaStake,
          seen,
        });
        lines.push({
          title: r.acca.name,
          detail: r.acca.legs.map((l) => `${l.label}: ${l.question}`).join(" / "),
          odds: r.acca.odds,
          stake: r.acca.pence / 100,
          returns: r.acca.returns / 100,
          filed: null,
        });
        left = r.me.chips;
        slip.clear();
      } else {
        for (const s of sels) {
          try {
            const r = await call<Placed>(
              "bet",
              {
                marketId: s.marketId,
                side: s.side,
                outcome: s.outcome,
                chips: stakeOf(s),
                seen: s.p,
              },
              s.issueKey,
            );
            lines.push({
              title: `${r.slip.side === "lay" ? "Laid" : "Backed"} ${r.slip.outcome}`,
              detail: r.slip.question,
              odds: r.slip.odds,
              stake: r.slip.chips,
              returns: r.slip.returns,
              filed: r.slip.filed,
            });
            if (r.answer) answers.push(r.answer);
            left = r.me.chips;
            slip.remove(s.marketId);
          } catch (e) {
            const text = (e as Error).message;
            if (/price moved/i.test(text)) {
              await refreshMoved(s.marketId, s.issueKey);
              setErr("The odds changed on a selection. Check the new price and place again.");
            } else setErr(text);
          }
        }
      }
      if (lines.length) {
        setReceipt({ lines, answers, chipsLeft: left });
        reload?.();
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function cashOut(marketId: string) {
    try {
      const r = await call<{ chips: number }>("cash-out", { marketId });
      slip.toast(
        `Cashed out for ${r.chips.toLocaleString("en-GB", { maximumFractionDigits: 2 })} chips. Sensible. Dull, but sensible.`,
        "ok",
      );
      reload?.();
      if (!floor) setMine(await call<FloorView>("floor"));
    } catch (e) {
      slip.toast((e as Error).message, "err");
    }
  }

  const openBets =
    (myView?.myOpen.length ?? 0) + (myView?.myAccas.filter((a) => a.status === "open").length ?? 0);

  return (
    <section className={`dock${sheet ? " sheet" : ""}`} aria-label="Bet slip">
      <div className="dock-tabs" role="tablist" aria-label="Bet slip">
        <button role="tab" aria-selected={tab === "slip"} onClick={() => setTab("slip")}>
          Bet slip{sels.length > 0 && <span className="count">{sels.length}</span>}
        </button>
        <button role="tab" aria-selected={tab === "mine"} onClick={() => setTab("mine")}>
          My bets{openBets > 0 && <span className="count">{openBets}</span>}
        </button>
        {sheet && (
          <button className="close" aria-label="Close the slip" onClick={() => slip.setOpen(false)}>
            ×
          </button>
        )}
      </div>

      {tab === "slip" && receipt && (
        <div className="receipt" role="status">
          <div className="stamped" aria-hidden="true">
            PLACED
          </div>
          <h3>The Pit</h3>
          <div className="fine">Play money only · Licensed by nobody</div>
          {receipt.lines.map((l, i) => (
            <div className="rline" key={i}>
              <strong>{l.title}</strong> at {l.odds}
              <div className="rq">{l.detail}</div>
              <div className="rn">
                Stake {l.stake} · returns{" "}
                {l.returns.toLocaleString("en-GB", { maximumFractionDigits: 2 })}
              </div>
              {l.filed && <div className="filed-box">FILED ON THE WORK ITEM: {l.filed}</div>}
            </div>
          ))}
          {receipt.answers.length > 0 && (
            <div className="answers">
              <div className="fine">The room answers</div>
              {receipt.answers.map((a, i) => (
                <p key={i} className="answer" style={{ animationDelay: `${0.9 + i * 0.7}s` }}>
                  {a.text} Now {a.percent}%.
                </p>
              ))}
            </div>
          )}
          <div className="rn">Chips left: {receipt.chipsLeft}</div>
          <button className="go" onClick={() => setReceipt(null)} autoFocus>
            Another?
          </button>
        </div>
      )}

      {tab === "slip" && !receipt && (
        <div className="slip-body">
          {sels.length === 0 ? (
            <>
              <p className="slip-empty">
                Your slip is empty. Tap a price: <strong>Back</strong> if it will happen,{" "}
                <strong>Lay</strong> if it will not. At 9/2 you stake 2 to win 9.
              </p>
              <p className="slip-empty">
                Two or more books make an accumulator. Clive has never once paid out on a six-fold.
              </p>
            </>
          ) : (
            <>
              {canAcca && (
                <div className="mode" role="radiogroup" aria-label="How to bet">
                  <button role="radio" aria-checked={!accaMode} onClick={() => setMode("singles")}>
                    Singles
                  </button>
                  <button role="radio" aria-checked={accaMode} onClick={() => setMode("acca")}>
                    Accumulator
                  </button>
                </div>
              )}
              <ul className="sels">
                {sels.map((s) => {
                  const q = quotes[s.marketId];
                  return (
                    <li key={s.marketId} className={s.moved ? `moved ${s.moved}` : undefined}>
                      <button
                        className="x"
                        aria-label={`Remove ${s.question}`}
                        onClick={() => slip.remove(s.marketId)}
                      >
                        ×
                      </button>
                      <div className="sel-head">
                        <span className={`side ${s.side}`}>
                          {s.side === "lay" ? "Lay" : "Back"}
                        </span>{" "}
                        {s.label === "Yes" || s.label === "No" ? "" : `${s.label} `}
                        <strong className="sel-odds">{s.odds}</strong>
                        {s.moved && (
                          <span className="moved-tag">
                            {s.moved === "shortened" ? "Odds shortened" : "Odds drifted"}
                          </span>
                        )}
                      </div>
                      <div className="sel-q">{s.question}</div>
                      {!accaMode && (
                        <div className="stake-row">
                          {QUICK.map((n) => (
                            <button
                              key={n}
                              aria-pressed={stakeOf(s) === n}
                              onClick={() => setStakes((x) => ({ ...x, [s.marketId]: n }))}
                            >
                              {n}
                            </button>
                          ))}
                          <input
                            type="number"
                            min={1}
                            max={200}
                            aria-label={`Stake on ${s.question}`}
                            value={stakeOf(s) || ""}
                            onChange={(e) => {
                              const n = Number(e.target.value);
                              setStakes((x) => ({ ...x, [s.marketId]: n }));
                              slip.setStake(n);
                            }}
                            onKeyDown={(e) => e.key === "Enter" && void place()}
                          />
                          <span className="ret">
                            {q === undefined ? (
                              "…"
                            ) : typeof q === "string" ? (
                              <span className="bad">{q}</span>
                            ) : (
                              <>
                                returns{" "}
                                {(q.returns / 100).toLocaleString("en-GB", {
                                  maximumFractionDigits: 2,
                                })}
                              </>
                            )}
                          </span>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              {accaMode && (
                <div className="acca-box">
                  <div className="acca-head">
                    {typeof acca === "object" && acca ? (
                      <>
                        <span className="acca-name">{acca.name}</span>{" "}
                        <span className="acca-odds">{acca.odds}</span>
                      </>
                    ) : (
                      <span className="acca-name">Accumulator</span>
                    )}
                  </div>
                  <div className="stake-row">
                    {ACCA_QUICK.map((n) => (
                      <button
                        key={n}
                        aria-pressed={accaStake === n}
                        onClick={() => setAccaStake(n)}
                      >
                        {n}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={1}
                      max={50}
                      aria-label="Accumulator stake"
                      value={accaStake || ""}
                      onChange={(e) => setAccaStake(Number(e.target.value))}
                      onKeyDown={(e) => e.key === "Enter" && void place()}
                    />
                  </div>
                  {typeof acca === "string" && <p className="bad">{acca}</p>}
                  {typeof acca === "object" && acca?.capped && (
                    <p className="fine-print">
                      Capped at 1,000 chips. The Pit's maximum payout was set after an incident.
                    </p>
                  )}
                  <p className="fine-print">
                    Fixed odds against the house, less Clive's 10% cut. Every leg must land; a void
                    leg drops out.
                  </p>
                </div>
              )}
              {err && (
                <p className="bad" role="alert">
                  {err}
                </p>
              )}
              <div className="totals">
                <span>Stake {total.toLocaleString("en-GB")}</span>
                <span>
                  Potential returns{" "}
                  <strong>{potential.toLocaleString("en-GB", { maximumFractionDigits: 2 })}</strong>
                </span>
              </div>
              <button className="place" onClick={() => void place()} disabled={busy || total <= 0}>
                {busy
                  ? "Printing…"
                  : `Place ${accaMode ? "accumulator" : sels.length > 1 ? `${sels.length} bets` : "bet"} · ${total.toLocaleString("en-GB")} chips`}
              </button>
              <button className="clear" onClick={slip.clear}>
                Clear the slip
              </button>
            </>
          )}
        </div>
      )}

      {tab === "mine" && (
        <div className="slip-body">
          {!myView && <p className="slip-empty">Fetching your slips…</p>}
          {myView &&
            myView.myOpen.length + myView.myAccas.length + myView.myResults.length === 0 && (
              <p className="slip-empty">
                No bets yet. Every great forecaster started with a small, nervous lay.
              </p>
            )}
          {myView && myView.myOpen.length > 0 && <h4>Open singles</h4>}
          {myView?.myOpen.map((p) => {
            const pl = p.cashValue + p.returned - p.staked;
            return (
              <div key={p.marketId} className="bet">
                <div className="sel-q">{p.question}</div>
                <div className="bet-row">
                  <span>Staked {chips(p.staked)}</span>
                  <span className={pl >= 0 ? "won" : "lost"}>
                    {pl >= 0 ? "+" : "−"}
                    {chips(Math.abs(pl))}
                  </span>
                  <button className="cash" onClick={() => void cashOut(p.marketId)}>
                    Cash out {chips(p.cashValue)}
                  </button>
                </div>
              </div>
            );
          })}
          {myView && myView.myAccas.length > 0 && <h4>Accumulators</h4>}
          {myView?.myAccas.map((a) => (
            <div key={a.id} className={`bet acca ${a.status}`}>
              <div className="bet-row">
                <strong>{a.name}</strong>
                <span>{a.odds}</span>
                <span className={a.status === "won" ? "won" : a.status === "lost" ? "lost" : ""}>
                  {a.status === "open"
                    ? `to return ${chips(a.returns)}`
                    : a.status === "won"
                      ? `paid ${chips(a.paid ?? 0)}`
                      : a.status === "void"
                        ? "void, stake back"
                        : "lost"}
                </span>
              </div>
              <ul className="legs">
                {a.legs.map((l) => (
                  <li key={l.marketId} className={l.result}>
                    <span aria-label={l.result}>
                      {l.result === "won"
                        ? "✓"
                        : l.result === "lost"
                          ? "✗"
                          : l.result === "void"
                            ? "–"
                            : "●"}
                    </span>{" "}
                    {l.label} · {l.question}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {myView && myView.myResults.length > 0 && <h4>Settled</h4>}
          {myView?.myResults.slice(0, 6).map((r) => (
            <div key={r.marketId} className="bet">
              <div className="sel-q">{r.question}</div>
              <div className="bet-row">
                <span className={`pip ${r.result}`}>
                  {r.result === "won" ? "W" : r.result === "lost" ? "L" : "V"}
                </span>
                <span className={r.net > 0 ? "won" : r.net < 0 ? "lost" : ""}>
                  {r.net > 0 ? "+" : r.net < 0 ? "−" : ""}
                  {chips(Math.abs(r.net))}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="dock-fine">Play money. Chips cannot be bought, and buy only work.</p>
    </section>
  );
}

/** The slip as a floating button and sheet, for the issue panel. */
export function SlipSheet() {
  const slip = useSlip();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!slip.open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && slip.setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [slip.open]);
  if (!slip.open)
    return slip.selections.length > 0 ? (
      <button className="slip-fab" onClick={() => slip.setOpen(true)}>
        Bet slip <span className="count">{slip.selections.length}</span>
      </button>
    ) : null;
  return (
    <div
      className="sheet-veil"
      ref={ref}
      onClick={(e) => e.target === ref.current && slip.setOpen(false)}
    >
      <div role="dialog" aria-modal="true" aria-label="Bet slip">
        <SlipDock sheet />
      </div>
    </div>
  );
}
