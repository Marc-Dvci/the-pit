import { useCallback, useEffect, useRef, useState } from "react";
import type { MarketCard } from "../../app/views";
import { onFloorChange } from "../api";

export const chips = (pence: number) =>
  (pence / 100).toLocaleString("en-GB", {
    minimumFractionDigits: pence % 100 ? 2 : 0,
    maximumFractionDigits: pence % 100 ? 2 : 0,
  });

export function when(iso: string) {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function ago(iso: string, now = Date.now()) {
  const m = Math.round((now - Date.parse(iso)) / 60000);
  if (m < 2) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export const KIND: Record<MarketCard["kind"], string> = {
  due: "Due date",
  release: "Release",
  count: "Count",
  sprint: "Sprint",
  flash: "Incident",
  ever: "Zombie watch",
  jql: "Custom",
};

/** Loads data, reloads when the floor changes anywhere on the site. */
export function useLive<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;
  const reload = useCallback(async () => {
    try {
      setData(await loadRef.current());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void reload();
    let off: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void onFloorChange(() => {
      clearTimeout(timer);
      timer = setTimeout(() => void reload(), 250);
    }).then((f) => (off = f));
    // Realtime is the fast path; a quiet poll while the page is in view covers any message that went astray.
    const poll = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") void reload();
    }, 20_000);
    return () => {
      off?.();
      clearTimeout(timer);
      clearInterval(poll);
    };
  }, deps);
  return { data, error, reload, setData };
}

export function Gap({ card, wide = false }: { card: MarketCard; wide?: boolean }) {
  const pts = card.inside.points;
  const cls = Math.abs(pts) < 5 ? "flat" : pts < 0 ? "down" : "up";
  const arrow = Math.abs(pts) < 5 ? "≈" : pts < 0 ? "▼" : "▲";
  const label = card.outcomes.length > 2 ? ` on ${card.outcomes[card.inside.outcome]!.label}` : "";
  return (
    <span
      className={`gap ${cls}`}
      title="The inside view: how far the room's price sits from Clive's base-rate line"
    >
      {arrow} {Math.abs(pts)} pts{label}
      {wide && <span className="note">{card.inside.line}</span>}
    </span>
  );
}

export function Spark({
  values,
  house,
  width = 120,
  height = 34,
}: {
  values: number[];
  house?: number;
  width?: number;
  height?: number;
}) {
  if (values.length < 2) return <svg width={width} height={height} aria-hidden="true" />;
  const x = (i: number) => (i / (values.length - 1)) * (width - 4) + 2;
  const y = (p: number) => height - 3 - p * (height - 6);
  const d = values.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p).toFixed(1)}`).join(" ");
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Price from ${Math.round(values[0]! * 100)}% to ${Math.round(values.at(-1)! * 100)}%`}
    >
      {house !== undefined && (
        <line
          x1="2"
          x2={width - 2}
          y1={y(house)}
          y2={y(house)}
          stroke="rgba(246,244,238,0.55)"
          strokeDasharray="3 3"
          strokeWidth="1.2"
        />
      )}
      <path
        d={d}
        fill="none"
        stroke="#f1cf6b"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Odds({ card }: { card: MarketCard }) {
  if (card.outcomes.length === 2) {
    const yes = card.outcomes[0]!;
    return (
      <span className="odds" aria-label={`${yes.odds}, ${yes.percent} percent`}>
        {yes.odds}
        <small>{yes.percent}%</small>
      </span>
    );
  }
  return (
    <span className="ranges">
      {card.outcomes.map((o) => (
        <span className="r" key={o.label}>
          <span className="l">{o.label}</span>
          <br />
          <span className="o">{o.odds}</span>
        </span>
      ))}
    </span>
  );
}

export function Clive({ card }: { card: MarketCard }) {
  if (card.outcomes.length !== 2) return <span className="clive">see book</span>;
  const h = card.outcomes[0]!.house;
  return <span className="clive">{Math.round(h * 100)}%</span>;
}

export function Busy({ text = "Clive is doing the sums…" }: { text?: string }) {
  return (
    <p className="empty" role="status">
      {text}
    </p>
  );
}
