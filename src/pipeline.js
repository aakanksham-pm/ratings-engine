import fs from "node:fs";
import path from "node:path";
import { prepareData } from "./prepareData.js";
import { loadData } from "./parse.js";
import { computeRatings } from "./rate.js";
import { PATHS } from "./config.js";

const CACHE_FILE = path.join(PATHS.outputDir, "ratings.json");

// Run the full computation in memory: prepare -> parse -> compute.
export function runPipeline({ quiet = false } = {}) {
  const { matchesWorldCup, eventsWorldCup } = prepareData({ quiet });
  const data = loadData({
    matchesWorldCup,
    eventsWorldCup,
    playersPath: PATHS.players,
    teamsPath: PATHS.teams,
  });
  const ratings = computeRatings(data, { quiet });
  return { data, ratings };
}

// Convert the Map-based ratings into plain arrays for JSON persistence / lookup.
export function normalizeRatings(ratings) {
  return {
    generatedAt: new Date().toISOString(),
    players: [...ratings.playerRatings.values()],
    coaches: [...ratings.coachRatings.values()],
    playerMatchLog: ratings.playerMatchLog,
  };
}

export function writeCache(ratings) {
  const payload = normalizeRatings(ratings);
  fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
  fs.writeFileSync(CACHE_FILE, JSON.stringify(payload), "utf8");
  return CACHE_FILE;
}

// Load ratings for the lookup commands. Uses the cache written by `build` when
// present; otherwise recomputes in memory (quietly) so commands still work.
export function loadRatings() {
  if (fs.existsSync(CACHE_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));
    } catch {
      // fall through to recompute on a corrupt cache
    }
  }
  const { ratings } = runPipeline({ quiet: true });
  return normalizeRatings(ratings);
}
