#!/usr/bin/env node
/**
 * Project lint: no unfinished-work markers, console output only where it belongs, no debugger
 * statements, and no focused or skipped tests. Plain Node, no dependencies. Exits 1 on any hit.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIRS = ["src", "tests", "e2e", "scripts"];
const EXTENSIONS = new Set([".ts", ".tsx", ".mjs", ".cjs", ".js"]);
const SKIP_DIRS = new Set(["node_modules", "coverage", "dist"]);
/** This file names the banned words in its own patterns, so the word checks leave it alone. */
const SELF = "scripts/lint.mjs";

const MARKER = /\b(TODO|FIXME)\b/;
const CONSOLE_LOG = /\bconsole\.log\s*\(/;
const CONSOLE_ERROR_OR_WARN = /\bconsole\.(error|warn)\s*\(/;
const DEBUGGER = /(^|[;{}])\s*debugger\s*(;|$)/;
const FOCUSED_OR_SKIPPED = /\b(it|describe|test)\.(only|skip)(\.each)?\s*[(`]/;
const FOCUSED_BARE = /(^|[^\w.$])(fit|fdescribe)\s*\(/;

/** Lists the lintable files under a directory, skipping dependency and build folders. */
export function listFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || SKIP_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else if (entry.isFile() && EXTENSIONS.has(extname(entry.name))) out.push(full);
  }
  return out;
}

/** The problems in one file's text. `rel` is the path from the project root, with forward slashes. */
export function findProblems(rel, text) {
  const hits = [];
  const logAllowed = rel.startsWith("scripts/") && /\.(mjs|cjs)$/.test(rel);
  const errorAllowed = rel.startsWith("scripts/") || rel === "src/index.ts";
  text.split(/\r?\n/).forEach((line, i) => {
    const add = (message) => hits.push({ file: rel, line: i + 1, message });
    const marker = rel === SELF ? null : MARKER.exec(line);
    if (marker) add(`${marker[1]} left in the code`);
    if (!logAllowed && CONSOLE_LOG.test(line))
      add("console.log is only allowed in scripts/*.mjs and scripts/*.cjs");
    if (!errorAllowed && CONSOLE_ERROR_OR_WARN.test(line))
      add("console.error and console.warn are only allowed in src/index.ts and scripts/");
    if (DEBUGGER.test(line)) add("debugger statement");
    if (FOCUSED_OR_SKIPPED.test(line) || FOCUSED_BARE.test(line))
      add("focused or skipped test: remove .only / .skip / fit / fdescribe before committing");
  });
  return hits;
}

/** Runs every check under the project root. Returns the exit code. */
export function main(root = ROOT) {
  const paths = DIRS.flatMap((d) =>
    existsSync(join(root, d)) ? listFiles(join(root, d)) : [],
  ).sort();
  const hits = [];
  for (const full of paths) {
    const rel = relative(root, full).split(sep).join("/");
    hits.push(...findProblems(rel, readFileSync(full, "utf8")));
  }
  if (hits.length) {
    for (const h of hits) console.error(`${h.file}:${h.line}: ${h.message}`);
    const badFiles = new Set(hits.map((h) => h.file)).size;
    console.error(`lint: ${hits.length} problem(s) in ${badFiles} file(s)`);
    return 1;
  }
  console.log(`lint: ${paths.length} files clean`);
  return 0;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = main();
}
