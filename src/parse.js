import fs from "node:fs";
import { safeInt, decodeUnicodeEscapes } from "./utils.js";
import { computeMatchMinutes, durationToMinutes } from "./minutes.js";

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

// Human-readable player name: prefer shortName, fall back to first + last.
// Decodes the source data's literal "\uXXXX" escape sequences into real chars.
function playerName(p) {
  const short = decodeUnicodeEscapes(p.shortName ?? "").trim();
  if (short) return short;
  const full = [p.firstName, p.lastName]
    .map((x) => decodeUnicodeEscapes(x ?? "").trim())
    .filter(Boolean)
    .join(" ")
    .trim();
  return full || `Player ${p.wyId}`;
}

// The event names we count toward player dimensions.
const COUNTED_EVENTS = new Set(["Pass", "Duel", "Shot", "Others on the ball"]);

// Load and normalize the four inputs into structures the rating step consumes.
//
// Returns:
//   players:           Map<id, { id, name, role, teamId, birthDate }>
//   teams:             Map<id, name>
//   matches:           Array of normalized matches (chronological)
//   playerMatchStats:  Array<{ playerId, matchId, date, teamId, opponentId,
//                              minutes, goals, assists, pass, duel, shot,
//                              othersOnBall }>
export function loadData({ matchesWorldCup, eventsWorldCup, playersPath, teamsPath }) {
  const playersRaw = readJson(playersPath);
  const teamsRaw = readJson(teamsPath);
  const matchesRaw = readJson(matchesWorldCup);

  const players = new Map();
  for (const p of playersRaw) {
    players.set(p.wyId, {
      id: p.wyId,
      name: playerName(p),
      role: p.role?.name ?? "Unknown",
      teamId: p.currentTeamId ?? null,
      birthDate: p.birthDate ?? null,
    });
  }

  const teams = new Map();
  for (const t of teamsRaw) teams.set(t.wyId, decodeUnicodeEscapes(t.name));

  // Per (matchId, playerId) event counts. Streaming-friendly accumulation.
  const eventsRaw = readJson(eventsWorldCup);
  const eventCounts = new Map(); // key `${matchId}:${playerId}` -> {pass,duel,shot,othersOnBall}
  for (const e of eventsRaw) {
    if (!COUNTED_EVENTS.has(e.eventName)) continue;
    if (e.playerId == null || e.matchId == null) continue;
    const key = `${e.matchId}:${e.playerId}`;
    let c = eventCounts.get(key);
    if (!c) {
      c = { pass: 0, duel: 0, shot: 0, othersOnBall: 0 };
      eventCounts.set(key, c);
    }
    switch (e.eventName) {
      case "Pass":
        c.pass += 1;
        break;
      case "Duel":
        c.duel += 1;
        break;
      case "Shot":
        c.shot += 1;
        break;
      case "Others on the ball":
        c.othersOnBall += 1;
        break;
      default:
        break;
    }
  }

  // Normalize matches and build per-player-per-match stats.
  const matches = [];
  const playerMatchStats = [];

  for (const m of matchesRaw) {
    const teamIds = Object.keys(m.teamsData || {}).map((k) => Number(k));
    if (teamIds.length !== 2) continue;

    const fullMinutes = durationToMinutes(m.duration);
    const minutesByPlayer = computeMatchMinutes(m);

    const [tA, tB] = teamIds;
    const opponentOf = { [tA]: tB, [tB]: tA };

    const teamSummaries = teamIds.map((teamId) => {
      const td = m.teamsData[teamId];
      return {
        teamId,
        opponentId: opponentOf[teamId],
        coachId: td.coachId ?? null,
        score: safeInt(td.score),
        scoreHT: safeInt(td.scoreHT),
        side: td.side ?? null,
      };
    });

    matches.push({
      matchId: m.wyId,
      date: m.dateutc ?? m.date ?? null,
      label: m.label ?? "",
      duration: m.duration ?? "Regular",
      fullMinutes,
      winner: m.winner ?? 0,
      teams: teamSummaries,
    });

    // Per-player stats: iterate lineup + bench, attach minutes/goals/assists/events.
    for (const teamId of teamIds) {
      const td = m.teamsData[teamId];
      const opponentId = opponentOf[teamId];
      const roster = [
        ...(td.formation?.lineup ?? []),
        ...(td.formation?.bench ?? []),
      ];
      for (const entry of roster) {
        const playerId = entry.playerId;
        if (playerId == null) continue;
        const minutes = minutesByPlayer.get(playerId) ?? 0;
        if (minutes <= 0) continue; // didn't take the field
        const counts =
          eventCounts.get(`${m.wyId}:${playerId}`) ?? {
            pass: 0,
            duel: 0,
            shot: 0,
            othersOnBall: 0,
          };
        playerMatchStats.push({
          playerId,
          matchId: m.wyId,
          date: m.dateutc ?? m.date ?? null,
          teamId,
          opponentId,
          minutes,
          goals: safeInt(entry.goals),
          assists: safeInt(entry.assists),
          pass: counts.pass,
          duel: counts.duel,
          shot: counts.shot,
          othersOnBall: counts.othersOnBall,
        });
      }
    }
  }

  // Chronological order helps the recency-weighted trend.
  matches.sort((a, b) => String(a.date).localeCompare(String(b.date)));

  return { players, teams, matches, playerMatchStats };
}
