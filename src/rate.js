import { percentile, variance, round } from "./utils.js";
import { PLAYER_WEIGHTS, RECENCY_DECAY, MIN_PEER_GROUP } from "./config.js";

const PLAYER_DIMS = ["distribution", "attackingThreat", "defensive", "involvement"];
const OUTFIELD_ROLES = new Set(["Defender", "Midfielder", "Forward"]);

const per90 = (count, minutes) => (minutes > 0 ? (count / minutes) * 90 : 0);

// Convert a set of accumulated counts + minutes into the four per-90 rates.
function ratesFromTotals(t) {
  return {
    distribution: per90(t.pass, t.minutes),
    attackingThreat: per90(t.shot + t.goals + t.assists, t.minutes),
    defensive: per90(t.duel, t.minutes),
    involvement: per90(t.pass + t.duel + t.othersOnBall, t.minutes),
  };
}

// Equal-weighted (per config) average of the four dimension scores.
function overallFromDims(dims) {
  let wSum = 0;
  let acc = 0;
  for (const d of PLAYER_DIMS) {
    const w = PLAYER_WEIGHTS[d] ?? 1;
    acc += (dims[d] ?? 0) * w;
    wSum += w;
  }
  return wSum > 0 ? acc / wSum : 0;
}

// Aggregate the per-match stats into tournament totals per player.
function aggregatePlayers(playerMatchStats) {
  const agg = new Map();
  for (const s of playerMatchStats) {
    let a = agg.get(s.playerId);
    if (!a) {
      a = {
        playerId: s.playerId,
        minutes: 0,
        pass: 0,
        duel: 0,
        shot: 0,
        othersOnBall: 0,
        goals: 0,
        assists: 0,
        numMatches: 0,
      };
      agg.set(s.playerId, a);
    }
    a.minutes += s.minutes;
    a.pass += s.pass;
    a.duel += s.duel;
    a.shot += s.shot;
    a.othersOnBall += s.othersOnBall;
    a.goals += s.goals;
    a.assists += s.assists;
    a.numMatches += 1;
  }
  return agg;
}

// Decide which peer set scores a given role, falling back to a broader group
// when the role has too few players to make percentiles meaningful.
function resolvePeerSets(aggList, players, log) {
  const byRole = new Map();
  for (const a of aggList) {
    const role = players.get(a.playerId)?.role ?? "Unknown";
    if (!byRole.has(role)) byRole.set(role, []);
    byRole.get(role).push(a);
  }

  const outfield = aggList.filter((a) =>
    OUTFIELD_ROLES.has(players.get(a.playerId)?.role)
  );

  const peerSetByRole = new Map();
  for (const [role, group] of byRole) {
    if (group.length >= MIN_PEER_GROUP) {
      peerSetByRole.set(role, group);
      continue;
    }
    const fallback = role === "Goalkeeper" ? aggList : outfield;
    log(
      `Warning: position group "${role}" has only ${group.length} player(s) ` +
        `(< ${MIN_PEER_GROUP}); falling back to ${
          role === "Goalkeeper" ? "all players" : "all outfield players"
        } (${fallback.length}) for percentile ranking.`
    );
    peerSetByRole.set(role, fallback);
  }
  return { peerSetByRole, byRole };
}

// Build, for each role, the reference per-90 rate distribution per dimension
// (drawn from that role's resolved peer set). Reused for tournament and
// per-match scoring so both share one stable reference.
function buildPeerRateArrays(peerSetByRole, ratesByPlayer) {
  const arraysByRole = new Map();
  for (const [role, peers] of peerSetByRole) {
    const arrays = { distribution: [], attackingThreat: [], defensive: [], involvement: [] };
    for (const p of peers) {
      const r = ratesByPlayer.get(p.playerId);
      for (const d of PLAYER_DIMS) arrays[d].push(r[d]);
    }
    arraysByRole.set(role, arrays);
  }
  return arraysByRole;
}

function scoreDims(rates, peerArrays) {
  const dims = {};
  for (const d of PLAYER_DIMS) {
    dims[d] = round(percentile(peerArrays[d], rates[d]));
  }
  return dims;
}

// Recency-weighted rolling rating: weight = RECENCY_DECAY ^ matchesAgo, with the
// most recent match (matchesAgo = 0) weighted 1.0.
function rollingRating(orderedOveralls) {
  const n = orderedOveralls.length;
  if (n === 0) return null;
  let wSum = 0;
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const matchesAgo = n - 1 - i; // last element is most recent
    const w = RECENCY_DECAY ** matchesAgo;
    acc += w * orderedOveralls[i];
    wSum += w;
  }
  return wSum > 0 ? round(acc / wSum) : null;
}

function computePlayerRatings(data, log) {
  const { players, teams, matches, playerMatchStats } = data;

  const agg = aggregatePlayers(playerMatchStats);
  const aggList = [...agg.values()];

  // Tournament per-90 rates per player.
  const ratesByPlayer = new Map();
  for (const a of aggList) ratesByPlayer.set(a.playerId, ratesFromTotals(a));

  const { peerSetByRole } = resolvePeerSets(aggList, players, log);
  const peerArraysByRole = buildPeerRateArrays(peerSetByRole, ratesByPlayer);

  const roleOf = (id) => players.get(id)?.role ?? "Unknown";
  const matchById = new Map(matches.map((m) => [m.matchId, m]));

  // Tournament player ratings.
  const playerRatings = new Map();
  for (const a of aggList) {
    const role = roleOf(a.playerId);
    const peerArrays = peerArraysByRole.get(role);
    const dims = scoreDims(ratesByPlayer.get(a.playerId), peerArrays);
    const overall = round(overallFromDims(dims));
    const meta = players.get(a.playerId);
    playerRatings.set(a.playerId, {
      playerId: a.playerId,
      name: meta?.name ?? `Player ${a.playerId}`,
      team: teams.get(meta?.teamId) ?? "",
      position: role,
      minutesPlayed: round(a.minutes, 0),
      distribution: dims.distribution,
      attackingThreat: dims.attackingThreat,
      defensive: dims.defensive,
      involvement: dims.involvement,
      overallRating: overall,
      numMatches: a.numMatches,
    });
  }

  // Per-match player scores (scored against the same role reference distribution).
  const statsByPlayer = new Map();
  for (const s of playerMatchStats) {
    if (!statsByPlayer.has(s.playerId)) statsByPlayer.set(s.playerId, []);
    statsByPlayer.get(s.playerId).push(s);
  }

  const playerMatchLog = [];
  for (const [playerId, stats] of statsByPlayer) {
    stats.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const role = roleOf(playerId);
    const peerArrays = peerArraysByRole.get(role);

    const entries = [];
    for (const s of stats) {
      const rates = ratesFromTotals(s); // per-match per-90 rates
      const dims = scoreDims(rates, peerArrays);
      const overall = round(overallFromDims(dims));
      const match = matchById.get(s.matchId);
      entries.push({
        playerId,
        matchId: s.matchId,
        opponent: teams.get(s.opponentId) ?? String(s.opponentId),
        date: s.date,
        minutes: round(s.minutes, 0),
        passes: s.pass,
        shots: s.shot,
        duels: s.duel,
        touches: s.othersOnBall,
        goals: s.goals,
        assists: s.assists,
        distribution: dims.distribution,
        attackingThreat: dims.attackingThreat,
        defensive: dims.defensive,
        involvement: dims.involvement,
        overall,
        label: match?.label ?? "",
      });
    }

    const roll = rollingRating(entries.map((e) => e.overall));
    const rating = playerRatings.get(playerId);
    if (rating) {
      rating.rollingRating = roll;
      rating.trend = entries.slice(-5).map((e) => e.overall);
    }
    playerMatchLog.push(...entries);
  }

  return { playerRatings, playerMatchLog };
}

function computeCoachRatings(data, log) {
  const { matches, teams } = data;

  // Collect per-coach per-match result records.
  const coachMatches = new Map(); // coachId -> [{ matchId, teamId, points, goalDiff, ... }]
  for (const m of matches) {
    const [a, b] = m.teams;
    const scoreByTeam = { [a.teamId]: a.score, [b.teamId]: b.score };
    for (const t of m.teams) {
      if (t.coachId == null) continue;
      const oppScore = scoreByTeam[t.opponentId];
      let points;
      if (m.winner === 0 || m.winner == null) points = 1; // draw
      else if (m.winner === t.teamId) points = 3; // win
      else points = 0; // loss
      const goalDiff = t.score - oppScore;
      if (!coachMatches.has(t.coachId)) coachMatches.set(t.coachId, []);
      coachMatches.get(t.coachId).push({
        matchId: m.matchId,
        date: m.date,
        teamId: t.teamId,
        opponentId: t.opponentId,
        score: t.score,
        oppScore,
        points,
        goalDiff,
        resultScore: points + goalDiff, // per-match combined result signal
        label: m.label,
      });
    }
  }

  // First pass: per-coach aggregates.
  const coaches = [];
  for (const [coachId, recs] of coachMatches) {
    const avgPPG = recs.reduce((s, r) => s + r.points, 0) / recs.length;
    const avgGoalDiff = recs.reduce((s, r) => s + r.goalDiff, 0) / recs.length;
    const resultsRaw = avgPPG + avgGoalDiff;
    // Most frequent team is the coach's team for display.
    const teamCount = new Map();
    for (const r of recs) teamCount.set(r.teamId, (teamCount.get(r.teamId) ?? 0) + 1);
    const primaryTeamId = [...teamCount.entries()].sort((x, y) => y[1] - x[1])[0][0];
    coaches.push({
      coachId,
      teamId: primaryTeamId,
      numMatches: recs.length,
      avgPPG,
      avgGoalDiff,
      resultsRaw,
      resultScores: recs.map((r) => r.resultScore),
      records: recs.sort((x, y) => String(x.date).localeCompare(String(y.date))),
    });
  }

  // Results percentile across all coaches with >=1 match.
  const resultsRawArray = coaches.map((c) => c.resultsRaw);

  // Consistency = inverse variance of per-match result score, percentile-ranked
  // among coaches with >= 2 matches. Coaches with 1 match get null.
  const multiMatchCoaches = coaches.filter((c) => c.numMatches >= 2);
  for (const c of multiMatchCoaches) {
    c.invVariance = 1 / (1 + variance(c.resultScores));
  }
  const invVarArray = multiMatchCoaches.map((c) => c.invVariance);

  const coachRatings = new Map();
  for (const c of coaches) {
    const resultsScore = round(percentile(resultsRawArray, c.resultsRaw));
    let consistencyScore = null;
    if (c.numMatches >= 2) {
      consistencyScore = round(percentile(invVarArray, c.invVariance));
    }
    const lowConfidence = consistencyScore === null;
    const overallRating =
      consistencyScore === null
        ? resultsScore
        : round((resultsScore + consistencyScore) / 2);

    coachRatings.set(c.coachId, {
      coachId: c.coachId,
      name: teams.get(c.teamId) ?? `Coach ${c.coachId}`,
      team: teams.get(c.teamId) ?? "",
      resultsScore,
      consistencyScore,
      overallRating,
      numMatches: c.numMatches,
      lowConfidence,
      avgPPG: round(c.avgPPG, 2),
      avgGoalDiff: round(c.avgGoalDiff, 2),
      records: c.records,
    });
  }

  return { coachRatings };
}

// Top-level entry: compute all player and coach ratings + the per-match log.
export function computeRatings(data, { quiet = false } = {}) {
  const log = quiet ? () => {} : console.log;
  const { playerRatings, playerMatchLog } = computePlayerRatings(data, log);
  const { coachRatings } = computeCoachRatings(data, log);
  return { playerRatings, coachRatings, playerMatchLog };
}
