import fs from "node:fs";
import path from "node:path";
import { PATHS } from "./config.js";

// Serialize a single CSV field: quote when it contains a comma, quote, or newline,
// and escape embedded quotes by doubling them. null/undefined become empty.
function csvField(value) {
  if (value === null || value === undefined) return "";
  const s = String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

// Build CSV text from a header array and an array of row arrays.
function toCsv(header, rows) {
  const lines = [header.map(csvField).join(",")];
  for (const row of rows) lines.push(row.map(csvField).join(","));
  return lines.join("\n") + "\n";
}

function writeFileEnsured(filePath, contents) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, contents, "utf8");
}

export function writePlayerRatingsCsv(playerRatings, outDir = PATHS.outputDir) {
  const header = [
    "playerId",
    "name",
    "team",
    "position",
    "minutesPlayed",
    "distribution",
    "attackingThreat",
    "defensive",
    "involvement",
    "overallRating",
    "numMatches",
  ];
  const rows = [...playerRatings.values()]
    .sort((a, b) => b.overallRating - a.overallRating)
    .map((p) => [
      p.playerId,
      p.name,
      p.team,
      p.position,
      p.minutesPlayed,
      p.distribution,
      p.attackingThreat,
      p.defensive,
      p.involvement,
      p.overallRating,
      p.numMatches,
    ]);
  const file = path.join(outDir, "player_ratings.csv");
  writeFileEnsured(file, toCsv(header, rows));
  return file;
}

export function writeCoachRatingsCsv(coachRatings, outDir = PATHS.outputDir) {
  const header = [
    "coachId",
    "name",
    "team",
    "resultsScore",
    "consistencyScore",
    "overallRating",
    "numMatches",
  ];
  const rows = [...coachRatings.values()]
    .sort((a, b) => b.overallRating - a.overallRating)
    .map((c) => [
      c.coachId,
      c.name,
      c.team,
      c.resultsScore,
      c.consistencyScore === null ? "" : c.consistencyScore,
      c.overallRating,
      c.numMatches,
    ]);
  const file = path.join(outDir, "coach_ratings.csv");
  writeFileEnsured(file, toCsv(header, rows));
  return file;
}

export function writePlayerMatchLogCsv(playerMatchLog, outDir = PATHS.outputDir) {
  const header = [
    "playerId",
    "matchId",
    "opponent",
    "date",
    "minutes",
    "distribution",
    "attackingThreat",
    "defensive",
    "involvement",
    "overall",
  ];
  const rows = playerMatchLog.map((e) => [
    e.playerId,
    e.matchId,
    e.opponent,
    e.date,
    e.minutes,
    e.distribution,
    e.attackingThreat,
    e.defensive,
    e.involvement,
    e.overall,
  ]);
  const file = path.join(outDir, "player_match_log.csv");
  writeFileEnsured(file, toCsv(header, rows));
  return file;
}

// Write all three output CSVs. Returns the list of written file paths.
export function writeAllCsvs({ playerRatings, coachRatings, playerMatchLog }, outDir = PATHS.outputDir) {
  return [
    writePlayerRatingsCsv(playerRatings, outDir),
    writeCoachRatingsCsv(coachRatings, outDir),
    writePlayerMatchLogCsv(playerMatchLog, outDir),
  ];
}
