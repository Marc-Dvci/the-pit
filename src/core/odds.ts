/**
 * Prices shown the way a British betting shop shows them: fractional odds from the traditional ladder.
 * A probability p pays (1 − p) / p to one, so 0.5 is evens, 0.6 is 4/6 (odds-on) and 0.2 is 4/1.
 */
const LADDER: [number, number][] = [
  [1, 100],
  [1, 66],
  [1, 50],
  [1, 40],
  [1, 33],
  [1, 25],
  [1, 20],
  [1, 16],
  [1, 14],
  [1, 12],
  [1, 10],
  [1, 9],
  [1, 8],
  [2, 15],
  [1, 7],
  [2, 13],
  [1, 6],
  [2, 11],
  [1, 5],
  [2, 9],
  [1, 4],
  [2, 7],
  [3, 10],
  [1, 3],
  [4, 11],
  [2, 5],
  [4, 9],
  [1, 2],
  [8, 15],
  [4, 7],
  [8, 13],
  [4, 6],
  [8, 11],
  [4, 5],
  [5, 6],
  [10, 11],
  [1, 1],
  [11, 10],
  [6, 5],
  [5, 4],
  [11, 8],
  [6, 4],
  [13, 8],
  [7, 4],
  [15, 8],
  [2, 1],
  [9, 4],
  [5, 2],
  [11, 4],
  [3, 1],
  [10, 3],
  [7, 2],
  [4, 1],
  [9, 2],
  [5, 1],
  [11, 2],
  [6, 1],
  [13, 2],
  [7, 1],
  [15, 2],
  [8, 1],
  [17, 2],
  [9, 1],
  [10, 1],
  [11, 1],
  [12, 1],
  [14, 1],
  [16, 1],
  [20, 1],
  [25, 1],
  [33, 1],
  [40, 1],
  [50, 1],
  [66, 1],
  [100, 1],
];

export type Fraction = { num: number; den: number };

/** Implied probability of fractional odds num/den: den / (num + den). */
export const implied = ({ num, den }: Fraction) => den / (num + den);

/** The ladder price closest to probability p, measured in implied probability. */
export function fractional(p: number): Fraction {
  if (!Number.isFinite(p) || p <= 0 || p >= 1)
    throw new Error("A price must be strictly between 0 and 1");
  let best = LADDER[0]!;
  let gap = Infinity;
  for (const step of LADDER) {
    const d = Math.abs(implied({ num: step[0], den: step[1] }) - p);
    if (d < gap) {
      gap = d;
      best = step;
    }
  }
  return { num: best[0], den: best[1] };
}

/** "Evens", "4/6", "5/2". */
export function oddsLabel(p: number): string {
  const { num, den } = fractional(p);
  return num === den ? "Evens" : `${num}/${den}`;
}

/** Shop-window description: odds-on, evens or odds-against. */
export function oddsSide(p: number): "odds-on" | "evens" | "odds-against" {
  const { num, den } = fractional(p);
  if (num === den) return "evens";
  return num < den ? "odds-on" : "odds-against";
}

/** Whole percentage points, as shown on a board card and in the Odds field. */
export const percent = (p: number) => Math.round(p * 100);
