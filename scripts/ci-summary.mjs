// Writes the test and coverage figures as Markdown for the CI run page.
// Usage: node scripts/ci-summary.mjs >> "$GITHUB_STEP_SUMMARY"
import { readFileSync } from "node:fs";
import { relative } from "node:path";

const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const pct = (m) => `${m.pct.toFixed(1)} %`;

const tests = read("coverage/tests.json");
const coverage = read("coverage/coverage-summary.json");
const files = tests.testResults.length;

const lines = [
  "## The Pit",
  "",
  "| Check | Result |",
  "|---|---|",
  `| Unit and integration tests, random order | ${tests.numPassedTests} of ${tests.numTotalTests} passed, in ${files} files |`,
  `| Skipped | ${tests.numPendingTests + tests.numTodoTests} |`,
  `| Engine and service coverage, lines | ${pct(coverage.total.lines)} |`,
  `| Engine and service coverage, branches | ${pct(coverage.total.branches)} |`,
  "",
  "### Coverage by module (`src/core`, `src/app`)",
  "",
  "| Module | Lines | Branches | Functions |",
  "|---|---:|---:|---:|",
  ...Object.entries(coverage)
    .filter(([file]) => file !== "total")
    .map(
      ([file, m]) =>
        `| ${relative(process.cwd(), file).replaceAll("\\", "/")} | ${pct(m.lines)} | ${pct(m.branches)} | ${pct(m.functions)} |`,
    ),
];
console.log(lines.join("\n"));
