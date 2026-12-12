#!/usr/bin/env node
/**
 * The two figures on real tickets, drawn from docs/backtest.json: docs/silence.png and docs/clive.png,
 * 2400 x 1600. Needs a Playwright Chromium.
 *
 *   node scripts/figures.mjs
 */
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const at = (p) => new URL(`../${p}`, import.meta.url);
const data = JSON.parse(readFileSync(at("docs/backtest.json"), "utf8"));
const INK = "#1d1d1b";
const RED = "#c8352b";
const GREY = "#77776f";
const font = `font-family="Segoe UI, Inter, Helvetica, Arial, sans-serif"`;
const text = (x, y, s, size, fill = INK, more = "") =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${font} ${more}>${s}</text>`;

/** One mark per ticket: silent the day before in ink, anything said in red. */
function silence() {
  const eve = data.jiraSaid.silence.find((s) => s.daysBefore === 1);
  const cols = 132;
  const pitch = 8.1;
  const x0 = (1200 - cols * pitch) / 2;
  const marks = Array.from({ length: eve.tickets }, (_, i) => {
    const x = x0 + (i % cols) * pitch;
    const y = 330 + Math.floor(i / cols) * pitch;
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="5.6" height="5.6" rx="1.4" fill="${i < eve.silent ? INK : RED}"/>`;
  }).join("");
  const spoke = eve.tickets - eve.silent;
  return `${text(64, 206, `${Math.round(eve.share * 100)}%`, 190, INK, 'font-weight="700" letter-spacing="-6"')}
${text(490, 96, `of ${eve.tickets.toLocaleString("en-GB")} tickets that did not meet their`, 31)}
${text(490, 138, "first due date showed no warning in Jira", 31)}
${text(490, 180, "the day before: no flag, no blocked status,", 31)}
${text(490, 222, "no moved date.", 31)}
${marks}
${text(x0 + cols * pitch - 4, 752, `${spoke} tickets that said something`, 24, RED, 'text-anchor="end" font-weight="600"')}
${text(x0, 752, "One mark is one ticket, on 16 public Jiras", 24, GREY)}`;
}

/** Left: what Clive said against what happened. Right: his error beside the due date's and a coin's. */
function clive() {
  const { bands, brier, priced } = data.clive;
  const L = 110;
  const T = 120;
  const S = 560;
  const x = (p) => L + p * S;
  const y = (p) => T + (1 - p) * S;
  const grid = [0, 0.25, 0.5, 0.75, 1]
    .map(
      (p) =>
        `<line x1="${L}" x2="${L + S}" y1="${y(p)}" y2="${y(p)}" stroke="#e9e9e5"/>${text(L - 14, y(p) + 8, `${p * 100}%`, 21, GREY, 'text-anchor="end"')}${text(x(p), T + S + 34, `${p * 100}%`, 21, GREY, 'text-anchor="middle"')}`,
    )
    .join("");
  const marks = bands
    .filter((b) => b.tickets > 50)
    .map(
      (b) =>
        `<circle cx="${x(b.clive)}" cy="${y(b.happened)}" r="${Math.sqrt(b.tickets) * 0.95}" fill="${RED}" fill-opacity="0.86"/>`,
    )
    .join("");
  const bars = [
    ["The due date, taken at its word", brier.dueDateTakenAtItsWord, INK],
    ["A coin", brier.coin, INK],
    ["Clive", brier.clive, RED],
  ]
    .map(([name, v, fill], i) => {
      const top = 250 + i * 150;
      return `${text(770, top - 16, name, 26, INK, fill === RED ? 'font-weight="700"' : "")}<rect x="770" y="${top}" width="${(v / 0.7) * 320}" height="46" rx="3" fill="${fill}"/>${text(782 + (v / 0.7) * 320, top + 34, v.toFixed(2), 30, fill, 'font-weight="700"')}`;
    })
    .join("");
  return `${text(L, 66, "What Clive said, and how often it landed", 30, INK, 'font-weight="700"')}
${grid}<line x1="${x(0)}" y1="${y(0)}" x2="${x(1)}" y2="${y(1)}" stroke="${GREY}" stroke-width="2.5" stroke-dasharray="8 8"/>${marks}
${text(x(0.8) - 16, y(0.8) - 10, "he is right", 21, GREY, 'text-anchor="end"')}
${text(x(0.5), T + S + 76, "Clive's price when the due date was set", 24, GREY, 'text-anchor="middle"')}
${text(770, 66, "Squared error, lower is better", 30, INK, 'font-weight="700"')}
${bars}
${text(770, 694, `${priced.toLocaleString("en-GB")} tickets from projects he had`, 24, GREY)}${text(770, 726, "not seen when his weight was set", 24, GREY)}`;
}

const browser = await chromium.launch({ executablePath: process.env.PIT_CHROMIUM || undefined });
const page = await browser.newPage({
  viewport: { width: 1200, height: 800 },
  deviceScaleFactor: 2,
});
for (const [name, draw] of [
  ["silence", silence],
  ["clive", clive],
]) {
  await page.setContent(
    `<body style="margin:0;background:#fff"><svg width="1200" height="800">${draw()}</svg></body>`,
  );
  await page.screenshot({ path: at(`docs/${name}.png`).pathname.replace(/^\/([A-Z]:)/i, "$1") });
  console.log(`docs/${name}.png`);
}
await browser.close();
