import { useEffect, useState } from "react";
import type { Pit } from "../../app/pit";
import { useSlip } from "../slip";
import { chips } from "./ui";

type FloorView = Awaited<ReturnType<Pit["floor"]>>;
type Win = { id: string; title: string; amount: number; line: string; sub: string };

const KEY = "pit.seen";

function seen(): Set<string> | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? new Set(JSON.parse(raw) as string[]) : null;
  } catch {
    return new Set();
  }
}
function remember(ids: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids.slice(-200)));
  } catch {
    // Private window: the celebration may repeat. There are worse things.
  }
}

/** When a slip you hold settles, the floor tells you: a winner's screen, or a quiet word. */
export function Celebrate({ floor }: { floor: FloorView }) {
  const slip = useSlip();
  const [win, setWin] = useState<Win | null>(null);

  useEffect(() => {
    const results = floor.myResults.map((r) => ({ id: `r:${r.marketId}`, r }));
    const accas = floor.myAccas
      .filter((a) => a.status !== "open")
      .map((a) => ({ id: `a:${a.id}`, a }));
    const all = [...results.map((x) => x.id), ...accas.map((x) => x.id)];
    const known = seen();
    if (!known) {
      remember(all);
      return;
    }
    const fresh = all.filter((id) => !known.has(id));
    if (fresh.length === 0) return;
    remember([...known, ...fresh]);
    const wins: Win[] = [];
    for (const { id, r } of results) {
      if (!fresh.includes(id)) continue;
      if (r.result === "won")
        wins.push({
          id,
          title: "Winner",
          amount: r.paid,
          line: r.line,
          sub: `${r.question} Clive had it at ${r.cliveHad}%.`,
        });
      else if (r.result === "lost") slip.toast(`${r.question} ${r.line}`, "lost");
      else slip.toast(`${r.question} ${r.line}`, "ok");
    }
    for (const { id, a } of accas) {
      if (!fresh.includes(id)) continue;
      if (a.status === "won")
        wins.push({
          id,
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
    }
    if (wins.length)
      setWin({
        ...wins[0]!,
        amount: wins.reduce((s, w) => s + w.amount, 0),
        title: wins.length > 1 ? `${wins.length} winners` : wins[0]!.title,
      });
  }, [floor.myResults, floor.myAccas]);

  if (!win) return null;
  return (
    <div
      className="win-veil"
      role="dialog"
      aria-modal="true"
      aria-labelledby="win-title"
      onClick={() => setWin(null)}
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
        <button className="place" autoFocus onClick={() => setWin(null)}>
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
