import { useState } from "react";
import type { Pit } from "../../app/pit";
import { IMPRINT, MASTHEAD, PRICE, STRAP, type Lead } from "../../core/paper";
import { call, openIssue } from "../api";
import { countdown, useSlip, useTick } from "../slip";
import { Busy, useLive } from "./ui";

type View = Awaited<ReturnType<Pit["paper"]>>;

/** The Late Edition: the floor as a front page. A tab on the floor, and a gadget on a Jira dashboard. */
export function Paper() {
  const { data, error, reload } = useLive<View>(() => call<View>("paper"));
  const slip = useSlip();
  const now = useTick();
  const [busy, setBusy] = useState<string | null>(null);
  if (error)
    return (
      <p className="err-line" role="alert">
        {error}
      </p>
    );
  if (!data) return <Busy text="Holding the front page…" />;

  async function flag(issueKey: string) {
    setBusy(issueKey);
    try {
      await call("raise-flag", { issueKey }, issueKey);
      slip.toast(`${issueKey} is flagged in Jira. The ticket has been informed.`, "ok");
      await reload();
    } catch (e) {
      slip.toast((e as Error).message, "err");
    } finally {
      setBusy(null);
    }
  }

  async function copy(text: string) {
    slip.toast(
      (await copyText(text))
        ? "Copied. Read it out slowly and look at nobody."
        : "Your browser would not let go of the clipboard.",
    );
  }

  const { lead } = data;
  return (
    <article className="paper" aria-label={MASTHEAD}>
      <header>
        <div className="ears">
          <span>{data.date}</span>
          <span>No. {data.edition}</span>
          <span>{PRICE}</span>
        </div>
        <h2 className="masthead">{MASTHEAD}</h2>
        <p className="paper-strap">{STRAP}</p>
      </header>

      <div className="front">
        <section className="lead" aria-label="The front page story">
          {lead ? (
            <>
              <h3 className="splash">{lead.headline}</h3>
              <p className="standfirst">{lead.standfirst}</p>
              <div className="lead-cols">
                <figure>
                  <PaperChart lead={lead} />
                  <figcaption>
                    {lead.name}: {lead.odds}, or {lead.percent}% to land on time. Dashes: Clive.
                  </figcaption>
                </figure>
                <div className="story">
                  {lead.body.map((p) => (
                    <p key={p}>{p}</p>
                  ))}
                  {lead.issueKey && (
                    <button className="ink-link" onClick={() => void openIssue(lead.issueKey!)}>
                      Open {lead.issueKey}
                    </button>
                  )}
                </div>
              </div>
            </>
          ) : (
            <>
              <h3 className="splash">No news. Suspicious</h3>
              <p className="standfirst">No books are open, so nobody has been proved wrong yet.</p>
            </>
          )}
        </section>

        <section className="chase" aria-labelledby="chase-h">
          <h3 id="chase-h">Jira has not heard</h3>
          <p className="deck">Work the room doubts, with no flag on it.</p>
          {data.stopPress.map((s) => (
            <p key={s} className="stop-press">
              <strong>Stop press</strong> {s}
            </p>
          ))}
          {data.chase.length === 0 && (
            <p className="story">
              Everything the room doubts already has a flag on it. Frame this page.
            </p>
          )}
          <ul>
            {data.chase.map((c) => (
              <li key={c.issueKey}>
                <div className="chase-top">
                  <span className="pct">{c.percent}%</span>
                  <div>
                    <button className="ink-link" onClick={() => void openIssue(c.issueKey)}>
                      {c.issueKey}
                    </button>{" "}
                    {c.summary}
                    <div className="ask">
                      {c.ask} Clive says {c.clive}%. Closes in {countdown(c.closesAt, now).text}.
                    </div>
                  </div>
                </div>
                <button
                  className="flag-btn"
                  disabled={busy !== null}
                  aria-label={busy === c.issueKey ? undefined : `Flag it in Jira: ${c.issueKey}`}
                  onClick={() => void flag(c.issueKey)}
                >
                  {busy === c.issueKey ? "Telling Jira…" : "Flag it in Jira"}
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="below-fold">
        {data.outlook && (
          <section>
            <h3>Release weather</h3>
            <p className="big-n">{data.outlook.percent}%</p>
            <p>
              <strong>{data.outlook.name}.</strong> {data.outlook.text}
            </p>
          </section>
        )}
        {data.vacancies.length > 0 && (
          <section>
            <h3>Situations vacant</h3>
            {data.vacancies.map((v) => (
              <p key={v.issueKey}>
                <strong>{v.chips} chips</strong> for whoever will take {v.issueKey}, “{v.summary}”.
                Rising daily. Own torch an advantage.
              </p>
            ))}
          </section>
        )}
        {data.deaths.length > 0 && (
          <section>
            <h3>Deaths</h3>
            {data.deaths.map((d) => (
              <p key={d}>{d}</p>
            ))}
          </section>
        )}
        <section>
          <h3>Corrections</h3>
          {data.corrections.length === 0 ? (
            <p>Clive has nothing to correct, and has asked us to print that.</p>
          ) : (
            data.corrections.map((c) => <p key={c}>{c}</p>)
          )}
        </section>
        <section>
          <h3>Clive writes</h3>
          <p className="clive-col">{data.clive}</p>
        </section>
        <section>
          <h3>Small ads</h3>
          {data.ads.map((a) => (
            <p key={a} className="ad">
              {a}
            </p>
          ))}
        </section>
      </div>

      <footer>
        <span>{IMPRINT}</span>
        <button className="ink-link" onClick={() => void copy(data.standup)}>
          Copy for stand-up
        </button>
      </footer>
    </article>
  );
}

/** The clipboard API where the frame allows it, the older route where it does not. */
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

/** The lead's price in ink, from the first trade to now, with Clive's line dashed. */
function PaperChart({ lead }: { lead: Lead }) {
  const W = 420;
  const H = 190;
  const v = lead.spark;
  const x = (i: number) => 4 + (i / Math.max(1, v.length - 1)) * (W - 90);
  const y = (p: number) => 10 + (1 - p) * (H - 20);
  const d = v.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p).toFixed(1)}`).join(" ");
  const last = v.at(-1) ?? 0;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`${lead.name}, from ${Math.round((v[0] ?? 0) * 100)}% to ${lead.percent}%. Clive: ${lead.clive}%.`}
    >
      <line x1="0" x2={W} y1={y(0)} y2={y(0)} stroke="currentColor" strokeWidth="1.5" />
      <line
        x1="0"
        x2={W - 84}
        y1={y(lead.house)}
        y2={y(lead.house)}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeDasharray="7 6"
      />
      <path
        d={d}
        fill="none"
        stroke="var(--paper-red)"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={x(v.length - 1)} cy={y(last)} r="8" fill="var(--paper-red)" />
      <text x={W - 70} y={y(last) + 11} className="n" fill="var(--paper-red)">
        {lead.percent}%
      </text>
      {Math.abs(lead.percent - lead.clive) > 12 && (
        <text x={W - 70} y={y(lead.house) + 8} className="n small" fill="currentColor">
          {lead.clive}%
        </text>
      )}
    </svg>
  );
}
