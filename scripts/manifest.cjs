// Checks manifest.yml with Atlassian's published validator.
// Forge requires app.rovo for rovo:skill and rovo:mcp from 5 January 2027, but the schema in @forge/manifest 13.10.0
// does not list it yet. So app.rovo is checked here, against the limits in the manifest reference, and the rest of the
// file goes to the validator without it.
const { validate } = require("@forge/manifest");
const { parseDocument } = require("yaml");
const fs = require("node:fs");
const path = require("node:path");

const REPO = path.resolve(".");

function rovoProblems(manifest) {
  const modules = manifest.modules ?? {};
  const rovo = manifest.app?.rovo;
  if (!rovo) return modules["rovo:skill"] || modules["rovo:mcp"] ? ["app.rovo is missing"] : [];
  const problems = [];
  const text = (v) => typeof v === "string" && v.length > 0;
  if (!text(rovo.tag) || rovo.tag.length > 8)
    problems.push("app.rovo.tag must be 1 to 8 characters");
  if (!text(rovo.description) || rovo.description.length > 100)
    problems.push("app.rovo.description must be 1 to 100 characters");
  if (!Array.isArray(rovo.keywords) || !rovo.keywords.length || !rovo.keywords.every(text))
    problems.push("app.rovo.keywords must be a list of words");
  else if (rovo.keywords.join("").length > 50)
    problems.push("app.rovo.keywords must not exceed 50 characters together");
  for (const skill of modules["rovo:skill"] ?? []) {
    const file = path.join(REPO, skill.source.dir, "SKILL.md");
    const name = /^name:\s*(\S+)/m.exec(fs.readFileSync(file, "utf8"))?.[1] ?? "";
    if (!name || name.length > 55)
      problems.push(`${skill.source.dir}: the skill name must be 1 to 55 characters`);
  }
  return problems;
}

(async () => {
  const doc = parseDocument(fs.readFileSync("manifest.yml", "utf8"));
  const problems = rovoProblems(doc.toJS());
  doc.deleteIn(["app", "rovo"]);
  // The validator resolves prompts and resources from the manifest's folder, so the copy sits beside it.
  const copy = path.join(REPO, ".manifest-check.yml");
  let result;
  try {
    fs.writeFileSync(copy, doc.toString());
    result = await validate(false, copy);
  } finally {
    fs.rmSync(copy, { force: true });
  }
  for (const p of problems) console.log(`error: ${p}`);
  for (const e of result.errors ?? []) console.log(`${e.level}: ${e.message}`);
  const valid = result.success && !problems.length;
  console.log(`Forge manifest: ${valid ? "valid" : "invalid"}`);
  process.exit(valid ? 0 : 1);
})();
