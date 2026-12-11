import { useEffect, useRef, useState } from "react";
import type { Pit } from "../../app/pit";
import { call } from "../api";
import { useSlip } from "../slip";
import { chips } from "./ui";

type FloorView = Awaited<ReturnType<Pit["floor"]>>;
type Win = { id: string; title: string; amount: number; line: string; sub: string };

/**
 * When a slip you hold settles, the floor tells you: a winner's screen, or a quiet word. What you have
 * seen is kept on your wallet, so it works the same in every browser and inside Jira's frames.
 */
export function Celebrate({ floor, reload }: { floor: FloorView; reload: () => void }) {
  const slip = useSlip();
  const [win, setWin] = useState<Win | null>(null);
  const shown = useRef(new Set<string>());

  useEffect(() => {
    const since = floor.me.seenThrough;
    const results = floor.myResults.filter(
      (r) => r.at > since && !shown.current.has(`r:${r.marketId}`),
    );
    const accas = floor.myAccas.filter(
      (a) => a.status !== "open" && (a.settledAt ?? "") > since && !shown.current.has(`a:${a.id}`),
    );
    if (results.length + accas.length === 0) return;
    results.forEach((r) => shown.current.add(`r:${r.marketId}`));
    accas.forEach((a) => shown.current.add(`a:${a.id}`));
    const wins: Win[] = [];
    for (const r of results) {
      if (r.result === "won")
        wins.push({
          id: r.marketId,
          title: "Winner",
          amount: r.paid,
          line: r.line,
          sub: `${r.question} Clive had it at ${r.cliveHad}%.`,
        });
      else slip.toast(`${r.question} ${r.line}`, r.result === "lost" ? "lost" : "ok");
    }
    for (const a of accas) {
      if (a.status === "won")
        wins.push({
          id: a.id,
          title: "Acca landed",
          amount: a.paid ?? 0,
          line: `${a.name} at ${a.odds}. Every leg came in. Clive is checking the footage.`,
          sub: a.legs.map((l) => l.question).join(" / "),
        });
      else if (a.status === "lost")
        slip.toast(
          `${a.name} down: ${a.legs.find((l) => l.result === "lost")?.question ?? "one leg"} let you down. They always do.`,
          "lost",
        );
      else slip.toast(`${a.name} void: every leg was called off. Stake back.`, "ok");
    }
    if (wins.length)
      setWin({
        ...wins[0]!,
        amount: wins.reduce((s, w) => s + w.amount, 0),
        title: wins.length > 1 ? `${wins.length} winners` : wins[0]!.title,
      });
    else void call("collect").catch(() => undefined);
  }, [floor.myResults, floor.myAccas, floor.me.seenThrough]);

  function collect() {
    setWin(null);
    void call("collect")
      .then(reload)
      .catch(() => undefined);
  }

  if (!win) return null;
  return (
    <div
      className="win-veil"
      role="dialog"
      aria-modal="true"
      aria-labelledby="win-title"
      onClick={collect}
    >
      <div className="coins" aria-hidden="true">
        {Array.from({ length: 28 }, (_, i) => (
          <i
            key={i}
            style={{
              left: `${(i * 37) % 100}%`,
              animationDelay: `${(i % 7) * 0.18}s`,
              animationDuration: `${1.6 + (i % 5) * 0.25}s`,
            }}
          />
        ))}
      </div>
      <div className="win" onClick={(e) => e.stopPropagation()}>
        <div className="win-stamp" id="win-title">
          {win.title}
        </div>
        <div className="win-amount">+{chips(win.amount)}</div>
        <div className="win-unit">chips, paid to your wallet</div>
        <p className="win-line">{win.line}</p>
        <p className="win-sub">{win.sub}</p>
        <button className="place" autoFocus onClick={collect}>
          Collect
        </button>
      </div>
    </div>
  );
}

/** The toasts: what the room did, what settled, what went wrong. */
export function Toasts() {
  const slip = useSlip();
  return (
    <div className="toasts" aria-live="polite">
      {slip.toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`} role={t.kind === "err" ? "alert" : "status"}>
          {t.kind === "room" && <span className="toast-tag">THE ROOM</span>}
          {t.text}
          <button aria-label="Dismiss" onClick={() => slip.dismiss(t.id)}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
