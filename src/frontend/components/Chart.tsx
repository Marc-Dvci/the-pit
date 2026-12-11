import type { PricePoint } from "../../core/model";

type Props = {
  history: PricePoint[];
  house: number;
  flaggedAt?: string | null;
  filings: { at: string }[];
  now?: number;
};

/** The price of Yes over time in chalk, Clive's line dashed, Jira's flag and insider filings marked. */
export function Chart({ history, house, flaggedAt, filings, now = Date.now() }: Props) {
  const W = 640;
  const H = 170;
  const pad = { l: 34, r: 10, t: 10, b: 22 };
  if (history.length === 0) return null;
  const t0 = Date.parse(history[0]!.t);
  const t1 = Math.max(now, Date.parse(history.at(-1)!.t), flaggedAt ? Date.parse(flaggedAt) : 0);
  const span = Math.max(1, t1 - t0);
  const x = (t: number) => pad.l + ((t - t0) / span) * (W - pad.l - pad.r);
  const y = (p: number) => pad.t + (1 - p) * (H - pad.t - pad.b);
  const pts = [
    ...history.map((h) => [Date.parse(h.t), h.p[0] ?? 0] as const),
    [t1, history.at(-1)!.p[0] ?? 0] as const,
  ];
  const d = pts
    .map(([t, p], i) => `${i ? "L" : "M"}${x(t).toFixed(1)},${y(p).toFixed(1)}`)
    .join(" ");
  const days = Math.floor(span / 86_400_000);
  const ticks = Array.from(
    { length: Math.min(days, 12) + 1 },
    (_, i) => t0 + i * Math.ceil(days / 12 || 1) * 86_400_000,
  ).filter((t) => t <= t1);
  const last = history.at(-1)!.p[0] ?? 0;
  const priceAt = (t: number) => {
    let p = history[0]!.p[0] ?? 0;
    for (const h of history) if (Date.parse(h.t) <= t) p = h.p[0] ?? p;
    return p;
  };
  return (
    <svg
      className="chart"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Price history: now ${Math.round(last * 100)}%, Clive ${Math.round(house * 100)}%`}
    >
      {[0, 0.5, 1].map((p) => (
        <g key={p}>
          <line x1={pad.l} x2={W - pad.r} y1={y(p)} y2={y(p)} stroke="rgba(246,244,238,0.12)" />
          <text
            x={pad.l - 6}
            y={y(p) + 4}
            textAnchor="end"
            fontSize="11"
            fill="rgba(246,244,238,0.6)"
            fontFamily="Oswald, sans-serif"
          >
            {p === 0.5 ? "Evens" : `${p * 100}%`}
          </text>
        </g>
      ))}
      {ticks.map((t) => (
        <text
          key={t}
          x={x(t)}
          y={H - 6}
          textAnchor="middle"
          fontSize="10"
          fill="rgba(246,244,238,0.5)"
          fontFamily="Oswald, sans-serif"
        >
          {new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(t))}
        </text>
      ))}
      <line
        x1={pad.l}
        x2={W - pad.r}
        y1={y(house)}
        y2={y(house)}
        stroke="#f6f4ee"
        strokeDasharray="6 5"
        strokeWidth="1.6"
        opacity="0.75"
      />
      <path
        d={d}
        fill="none"
        stroke="#f1cf6b"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {filings.map((f) => {
        const t = Date.parse(f.at);
        return (
          <circle
            key={f.at}
            cx={x(t)}
            cy={y(priceAt(t))}
            r="5"
            fill="#c8352b"
            stroke="#fff"
            strokeWidth="1.5"
          />
        );
      })}
      {flaggedAt && (
        <g>
          <line
            x1={x(Date.parse(flaggedAt))}
            x2={x(Date.parse(flaggedAt))}
            y1={pad.t}
            y2={H - pad.b}
            stroke="#ff8f80"
            strokeWidth="2"
          />
          <text
            x={x(Date.parse(flaggedAt)) - 4}
            y={pad.t + 12}
            textAnchor="end"
            fontSize="12"
            fill="#ff8f80"
            fontFamily="Caveat Brush, cursive"
          >
            Jira flags it
          </text>
        </g>
      )}
    </svg>
  );
}
