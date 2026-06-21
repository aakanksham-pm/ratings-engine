import { safeInt } from "./utils.js";
import { DURATION_MINUTES, DEFAULT_FULL_MINUTES } from "./config.js";

// Map a match's `duration` string ("Regular"/"ExtraTime"/"Penalties") to the
// number of minutes a player on the pitch for the whole match would log.
export function durationToMinutes(duration) {
  return DURATION_MINUTES[duration] ?? DEFAULT_FULL_MINUTES;
}

// Compute minutes played for every player in one team for one match.
//
// Rules:
//   - Lineup (starting XI) players begin at minute 0.
//   - A player subbed off (appears as `playerOut`) stops at that minute.
//   - A player subbed on (appears as `playerIn`, from the bench) starts at that
//     minute and plays to the end — unless they are also subbed off later.
//   - Players neither in the lineup nor subbed on did not play (omitted).
//
// `teamData` is one entry of match.teamsData; `fullMinutes` is the match length.
// Returns a Map<playerId, minutes>.
export function computeTeamMinutes(teamData, fullMinutes) {
  const result = new Map();
  const formation = teamData?.formation;
  if (!formation) return result;

  const lineup = Array.isArray(formation.lineup) ? formation.lineup : [];
  const bench = Array.isArray(formation.bench) ? formation.bench : [];
  const subs = Array.isArray(formation.substitutions)
    ? formation.substitutions
    : [];

  const subInMinute = new Map();
  const subOutMinute = new Map();
  for (const s of subs) {
    if (s.playerIn != null) subInMinute.set(s.playerIn, safeInt(s.minute));
    if (s.playerOut != null) subOutMinute.set(s.playerOut, safeInt(s.minute));
  }

  const clamp = (m) => Math.max(0, Math.min(m, fullMinutes));

  // Starters: on at 0, off at sub-out minute or full time.
  for (const p of lineup) {
    const id = p.playerId;
    if (id == null) continue;
    const off = subOutMinute.has(id) ? clamp(subOutMinute.get(id)) : fullMinutes;
    result.set(id, Math.max(0, off));
  }

  // Bench: only those who came on. On at sub-in minute, off at later sub-out or full time.
  for (const p of bench) {
    const id = p.playerId;
    if (id == null || !subInMinute.has(id)) continue;
    const on = clamp(subInMinute.get(id));
    const off = subOutMinute.has(id) ? clamp(subOutMinute.get(id)) : fullMinutes;
    result.set(id, Math.max(0, off - on));
  }

  return result;
}

// Compute minutes for every player across both teams in a match.
// Returns a Map<playerId, minutes>.
export function computeMatchMinutes(match) {
  const fullMinutes = durationToMinutes(match.duration);
  const all = new Map();
  for (const teamId of Object.keys(match.teamsData || {})) {
    const teamMinutes = computeTeamMinutes(match.teamsData[teamId], fullMinutes);
    for (const [id, min] of teamMinutes) all.set(id, min);
  }
  return all;
}
