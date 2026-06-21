import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Project root is ratings-engine/, repo root is its parent (where raw_data/ lives).
export const PROJECT_ROOT = path.resolve(__dirname, "..");
export const REPO_ROOT = path.resolve(PROJECT_ROOT, "..");

// Input data is read from the existing repo-root raw_data/ folder. We never copy
// into data/raw/ and never touch the network.
export const RAW_DIR = path.join(REPO_ROOT, "raw_data");

export const PATHS = {
  players: path.join(RAW_DIR, "players.json"),
  teams: path.join(RAW_DIR, "teams.json"),
  matchesZip: path.join(RAW_DIR, "matches.zip"),
  eventsZip: path.join(RAW_DIR, "events.zip"),
  matchesDir: path.join(RAW_DIR, "matches"),
  eventsDir: path.join(RAW_DIR, "events"),
  matchesWorldCup: path.join(RAW_DIR, "matches", "matches_World_Cup.json"),
  eventsWorldCup: path.join(RAW_DIR, "events", "events_World_Cup.json"),
  outputDir: path.join(PROJECT_ROOT, "data", "output"),
};

// Equal weights for v1; adjust here to retune the overall player rating.
export const PLAYER_WEIGHTS = {
  distribution: 1,
  attackingThreat: 1,
  defensive: 1,
  involvement: 1,
};

// Recency decay for the rolling trend rating: weight = RECENCY_DECAY ^ matchesAgo.
export const RECENCY_DECAY = 0.6;

// Minimum size of a position peer group before we fall back to a broader group.
export const MIN_PEER_GROUP = 5;

// Match duration field (string) -> minutes played for a full match.
export const DURATION_MINUTES = {
  Regular: 90,
  ExtraTime: 120,
  Penalties: 120,
};

export const DEFAULT_FULL_MINUTES = 90;
