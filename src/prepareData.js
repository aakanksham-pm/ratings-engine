import fs from "node:fs";
import path from "node:path";
import AdmZip from "adm-zip";
import { PATHS, RAW_DIR } from "./config.js";

// Verify the required source files exist in raw_data/. We never fetch anything
// from the network; if something is missing we throw a clear, actionable error.
function assertInputsExist() {
  const required = [
    { label: "players.json", file: PATHS.players },
    { label: "teams.json", file: PATHS.teams },
  ];

  // matches/events can be present either as the zip OR as already-extracted dirs.
  const hasMatches =
    fs.existsSync(PATHS.matchesZip) || fs.existsSync(PATHS.matchesDir);
  const hasEvents =
    fs.existsSync(PATHS.eventsZip) || fs.existsSync(PATHS.eventsDir);

  const missing = [];
  for (const { label, file } of required) {
    if (!fs.existsSync(file)) missing.push(label);
  }
  if (!hasMatches) missing.push("matches.zip (or extracted matches/ folder)");
  if (!hasEvents) missing.push("events.zip (or extracted events/ folder)");

  if (missing.length > 0) {
    throw new Error(
      `Missing required input file(s) in ${RAW_DIR}:\n` +
        missing.map((m) => `  - ${m}`).join("\n") +
        `\n\nPlace the Wyscout source files in raw_data/ and re-run. ` +
        `This tool never downloads data.`
    );
  }
}

// List the entries inside a zip so we can confirm which file is the World Cup one
// instead of assuming filenames. Returns the list of entryNames.
function listZipEntries(zipPath, label) {
  if (!fs.existsSync(zipPath)) return [];
  const zip = new AdmZip(zipPath);
  const names = zip
    .getEntries()
    .filter((e) => !e.isDirectory)
    .map((e) => e.entryName);
  console.log(`${label} (${zipPath}) contains:`);
  for (const name of names) console.log(`  - ${name}`);
  return names;
}

// Extract a zip into targetDir unless it already looks extracted (idempotent).
function ensureExtracted(zipPath, targetDir, label) {
  const alreadyExtracted =
    fs.existsSync(targetDir) &&
    fs.readdirSync(targetDir).some((f) => f.endsWith(".json"));

  if (alreadyExtracted) {
    console.log(`${label}: already extracted to ${targetDir}, skipping.`);
    return;
  }
  if (!fs.existsSync(zipPath)) {
    // No zip and not extracted — assertInputsExist should have caught this.
    throw new Error(`Cannot extract ${label}: ${zipPath} not found.`);
  }
  console.log(`${label}: extracting ${zipPath} -> ${targetDir} ...`);
  fs.mkdirSync(targetDir, { recursive: true });
  new AdmZip(zipPath).extractAllTo(targetDir, /* overwrite */ true);
  console.log(`${label}: extraction complete.`);
}

// Find the World Cup JSON inside an extracted directory. Confirms by inspecting
// the actual files on disk rather than hardcoding blindly.
function resolveWorldCupFile(dir, label) {
  if (!fs.existsSync(dir)) {
    throw new Error(`${label}: expected directory ${dir} after extraction.`);
  }
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
  const match = files.find((f) => /world[_ ]?cup/i.test(f));
  if (!match) {
    throw new Error(
      `${label}: could not find a World Cup JSON in ${dir}. Found: ${files.join(", ")}`
    );
  }
  return path.join(dir, match);
}

// Full preparation step: verify inputs, list zip contents, extract if needed,
// and resolve the World Cup file paths. Returns { matchesWorldCup, eventsWorldCup }.
export function prepareData({ quiet = false } = {}) {
  const log = quiet ? () => {} : console.log;

  assertInputsExist();

  // Listing is cheap and useful for confirming naming; only when zips exist.
  listZipEntries(PATHS.matchesZip, "matches.zip");
  listZipEntries(PATHS.eventsZip, "events.zip");

  ensureExtracted(PATHS.matchesZip, PATHS.matchesDir, "matches");
  ensureExtracted(PATHS.eventsZip, PATHS.eventsDir, "events");

  const matchesWorldCup = resolveWorldCupFile(PATHS.matchesDir, "matches");
  const eventsWorldCup = resolveWorldCupFile(PATHS.eventsDir, "events");

  log(`World Cup matches file: ${matchesWorldCup}`);
  log(`World Cup events file:  ${eventsWorldCup}`);

  return { matchesWorldCup, eventsWorldCup };
}
