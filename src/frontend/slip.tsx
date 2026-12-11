/**
 * The bet slip's state, shared by every screen: the selections a trader has tapped, the stake they
 * last used, how they like their odds shown, and the toasts that report what the room did.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { MarketCard, OutcomeView } from "../app/views";

export type Selection = {
  marketId: string;
  outcome: number;
  side: "back" | "lay";
  question: string;
  label: string;
  issueKey?: string;
  /** The room's price of the selection when it was tapped, or last refreshed. */
  p: number;
  odds: string;
  /** Set when the price moved since it was tapped: shortened (more likely) or drifted. */
  moved?: "shortened" | "drifted";
};

export type OddsFormat = "fractional" | "decimal" | "percent";

export type Toast = { id: number; text: string; kind: "room" | "ok" | "err" | "lost" };

type SlipState = {
  selections: Selection[];
  has: (marketId: string, outcome: number) => boolean;
  toggle: (card: MarketCard, outcome: number) => void;
  remove: (marketId: string) => void;
  refresh: (card: MarketCard) => void;
  clear: () => void;
  open: boolean;
  setOpen: (open: boolean) => void;
  stake: number;
  setStake: (n: number) => void;
  format: OddsFormat;
  setFormat: (f: OddsFormat) => void;
  toasts: Toast[];
  toast: (text: string, kind?: Toast["kind"]) => void;
  dismiss: (id: number) => void;
};

const Ctx = createContext<SlipState | null>(null);

const read = <T,>(store: Storage | undefined, key: string, fallback: T): T => {
  try {
    const raw = store?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const write = (store: Storage | undefined, key: string, value: unknown) => {
  try {
    store?.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be off in a private window; the slip still works for this visit.
  }
};
const session = typeof sessionStorage === "undefined" ? undefined : sessionStorage;
const local = typeof localStorage === "undefined" ? undefined : localStorage;

let toastId = 0;

export function SlipProvider({ children }: { children: ReactNode }) {
  const [selections, setSelections] = useState<Selection[]>(() => read(session, "pit.slip", []));
  const [open, setOpen] = useState(false);
  const [stake, setStakeState] = useState<number>(() => read(local, "pit.stake", 25));
  const [format, setFormatState] = useState<OddsFormat>(() =>
    read(local, "pit.format", "fractional"),
  );
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => write(session, "pit.slip", selections), [selections]);

  const has = useCallback(
    (marketId: string, outcome: number) =>
      selections.some((s) => s.marketId === marketId && s.outcome === outcome),
    [selections],
  );

  const toggle = useCallback((card: MarketCard, outcome: number) => {
    setSelections((now) => {
      if (now.some((s) => s.marketId === card.id && s.outcome === outcome))
        return now.filter((s) => !(s.marketId === card.id && s.outcome === outcome));
      const o = card.outcomes[outcome]!;
      const sel: Selection = {
        marketId: card.id,
        outcome,
        side: card.outcomes.length === 2 && outcome === 1 ? "lay" : "back",
        question: card.question,
        label: o.label,
        issueKey: card.issueKey,
        p: o.p,
        odds: o.odds,
      };
      // One selection per book: tapping the other side swaps it.
      return [...now.filter((s) => s.marketId !== card.id), sel].slice(-6);
    });
    setOpen(true);
  }, []);

  const remove = useCallback(
    (marketId: string) => setSelections((now) => now.filter((s) => s.marketId !== marketId)),
    [],
  );

  const refresh = useCallback((card: MarketCard) => {
    setSelections((now) =>
      now.map((s) => {
        if (s.marketId !== card.id) return s;
        const o = card.outcomes[s.outcome];
        if (!o || Math.abs(o.p - s.p) < 0.005) return s;
        return { ...s, p: o.p, odds: o.odds, moved: o.p > s.p ? "shortened" : "drifted" };
      }),
    );
  }, []);

  const clear = useCallback(() => setSelections([]), []);
  const setStake = useCallback((n: number) => {
    setStakeState(n);
    if (n >= 1) write(local, "pit.stake", n);
  }, []);
  const setFormat = useCallback((f: OddsFormat) => {
    setFormatState(f);
    write(local, "pit.format", f);
  }, []);
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback(
    (text: string, kind: Toast["kind"] = "ok") => {
      const id = ++toastId;
      setToasts((t) => [...t.slice(-3), { id, text, kind }]);
      setTimeout(() => dismiss(id), kind === "err" ? 9000 : 6500);
    },
    [dismiss],
  );

  const value = useMemo(
    () => ({
      selections,
      has,
      toggle,
      remove,
      refresh,
      clear,
      open,
      setOpen,
      stake,
      setStake,
      format,
      setFormat,
      toasts,
      toast,
      dismiss,
    }),
    [
      selections,
      has,
      toggle,
      remove,
      refresh,
      clear,
      open,
      stake,
      setStake,
      format,
      setFormat,
      toasts,
      toast,
      dismiss,
    ],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSlip(): SlipState {
  const s = useContext(Ctx);
  if (!s) throw new Error("The slip is used outside its provider");
  return s;
}

/** A price the way the trader likes it: 9/2, 5.50 or 18%. */
export function price(o: Pick<OutcomeView, "odds" | "p" | "percent">, format: OddsFormat): string {
  if (format === "percent") return `${o.percent}%`;
  if (format === "decimal") return (1 / Math.min(0.99, Math.max(0.01, o.p))).toFixed(2);
  return o.odds;
}

/** "closes in 2d 4h", "LAST CALL 3h 10m". */
export function countdown(
  iso: string,
  now = Date.now(),
): { text: string; urgent: boolean; closed: boolean } {
  const ms = Date.parse(iso) - now;
  if (ms <= 0) return { text: "betting closed", urgent: false, closed: true };
  const m = Math.floor(ms / 60000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const mm = m % 60;
  const text = d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${mm}m` : `${mm}m`;
  return { text, urgent: ms < 86_400_000, closed: false };
}

/** Re-renders every half minute, so countdowns tick. */
export function useTick(ms = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
