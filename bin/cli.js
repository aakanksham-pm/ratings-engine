#!/usr/bin/env node
import { Command } from "commander";
import { runPipeline, writeCache, loadRatings } from "../src/pipeline.js";
import { writeAllCsvs } from "../src/csvWriter.js";
import { normalizeText } from "../src/utils.js";

const program = new Command();

program
  .name("ratings-engine")
  .description(
    "Explainable football player & coach ratings from the Wyscout World Cup 2018 data."
  )
  .version("1.0.0");

// ---------------------------------------------------------------------------
// Presentation helpers
// ---------------------------------------------------------------------------

const SPARK = "▁▂▃▄▅▆▇█";

// Render a 0-100 series as an ASCII sparkline on a fixed 0-100 scale.
function sparkline(values) {
  if (!values || values.length === 0) return "";
  return values
    .map((v) => {
      const clamped = Math.max(0, Math.min(100, v ?? 0));
      const idx = Math.min(SPARK.length - 1, Math.floor((clamped / 100) * (SPARK.length - 1)));
      return SPARK[idx];
    })
    .join("");
}

function trendArrow(values) {
  if (!values || values.length < 2) return "→";
  const last = values[values.length - 1];
  const prev = values[values.length - 2];
  if (last > prev) return "↑";
  if (last < prev) return "↓";
  return "→";
}

function pluralPosition(position) {
  if (!position) return "peers";
  return `${position.toLowerCase()}s`;
}

const PLAYER_DIM_LABELS = {
  distribution: (pct, pos) =>
    `more passes per 90 than ${pct}% of ${pluralPosition(pos)}`,
  attackingThreat: (pct, pos) =>
    `more attacking output (shots + goals + assists) per 90 than ${pct}% of ${pluralPosition(pos)}`,
  defensive: (pct, pos) =>
    `more duels per 90 than ${pct}% of ${pluralPosition(pos)}`,
  involvement: (pct, pos) =>
    `more on-ball actions per 90 than ${pct}% of ${pluralPosition(pos)}`,
};

const PLAYER_DIM_TITLES = {
  distribution: "Distribution",
  attackingThreat: "Attacking Threat",
  defensive: "Defensive Contribution",
  involvement: "Involvement",
};

function printPlayerProfile(rating, log) {
  const matches = log
    .filter((e) => e.playerId === rating.playerId)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));

  console.log("");
  console.log(`${rating.name}`);
  console.log(
    `  ${rating.position} | ${rating.team || "Unknown team"} | based on ${rating.numMatches} match(es), ${rating.minutesPlayed} min`
  );

  const last = matches[matches.length - 1];
  if (last) {
    console.log("");
    console.log(`Last match: ${last.label || last.opponent} (${last.date})`);
    console.log(
      `  passes ${last.passes} | shots ${last.shots} | duels ${last.duels} | touches ${last.touches} | minutes ${last.minutes}`
    );
  }

  const trend = matches.slice(-5).map((e) => e.overall);
  if (trend.length > 0) {
    console.log("");
    console.log(
      `Trend (last ${trend.length}): ${sparkline(trend)} ${trendArrow(trend)}  [${trend.join(", ")}]`
    );
    if (rating.rollingRating != null) {
      console.log(`  Recency-weighted form rating: ${rating.rollingRating}`);
    }
  }

  console.log("");
  console.log(`Overall rating: ${rating.overallRating}/100`);
  for (const dim of ["distribution", "attackingThreat", "defensive", "involvement"]) {
    const score = rating[dim];
    const explain = PLAYER_DIM_LABELS[dim](score, rating.position);
    console.log(`  ${PLAYER_DIM_TITLES[dim]}: ${score}/100 — ${explain}`);
  }
  console.log("");
}

function resultLetter(points) {
  if (points === 3) return "W";
  if (points === 1) return "D";
  return "L";
}

function printCoachProfile(coach, log) {
  console.log("");
  console.log(`${coach.name} (coach)`);
  console.log(
    `  Team: ${coach.team || "Unknown"} | based on ${coach.numMatches} match(es)`
  );
  console.log(
    "  Note: coach ratings are a team-outcome proxy — the data has no coach-level"
  );
  console.log(
    "  actions, so this reflects results, not coaching decisions directly."
  );

  const records = coach.records || [];
  const last = records[records.length - 1];
  if (last) {
    console.log("");
    console.log(
      `Last match: ${last.label || `vs ${last.opponentId}`}  (${last.score}-${last.oppScore} ${resultLetter(last.points)})`
    );
  }

  if (records.length > 0) {
    console.log("");
    console.log("Match history:");
    for (const r of records) {
      console.log(
        `  ${r.date ?? ""}  ${resultLetter(r.points)}  ${r.score}-${r.oppScore}  ${r.label || ""}`
      );
    }
  }

  console.log("");
  console.log(`Overall rating: ${coach.overallRating}/100`);
  console.log(
    `  Results: ${coach.resultsScore}/100 — better combined results (avg ${coach.avgPPG} pts/game, ` +
      `goal diff ${coach.avgGoalDiff}) than ${coach.resultsScore}% of coaches`
  );
  if (coach.consistencyScore === null) {
    console.log(
      "  Consistency: insufficient data — only one match, so consistency can't be scored."
    );
    console.log("  Confidence: LOW — overall rating is based on Results alone.");
  } else {
    console.log(
      `  Consistency: ${coach.consistencyScore}/100 — more stable match-to-match results than ${coach.consistencyScore}% of coaches`
    );
  }
  console.log("");
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

program
  .command("build")
  .description("Run the full pipeline and write the output CSVs (no network).")
  .action(() => {
    const { ratings } = runPipeline({ quiet: false });
    const files = writeAllCsvs(ratings);
    const cache = writeCache(ratings);
    console.log("");
    console.log(
      `Computed ${ratings.playerRatings.size} player ratings and ${ratings.coachRatings.size} coach ratings.`
    );
    console.log("Wrote:");
    for (const f of files) console.log(`  - ${f}`);
    console.log(`  - ${cache} (lookup cache)`);
  });

program
  .command("player")
  .argument("<name>", "player name (case-insensitive substring match)")
  .description("Show a player's profile, last-match snapshot, trend, and ratings.")
  .action((name) => {
    const { players, playerMatchLog } = loadRatings();
    const q = normalizeText(name);
    const matches = players.filter((p) => normalizeText(p.name).includes(q));

    if (matches.length === 0) {
      console.log(`No player found matching "${name}".`);
      return;
    }
    if (matches.length > 1) {
      console.log(`Multiple players match "${name}" — please be more specific:`);
      for (const p of matches.slice(0, 25)) {
        console.log(`  - ${p.name} (${p.position}, ${p.team || "Unknown"})`);
      }
      if (matches.length > 25) console.log(`  ... and ${matches.length - 25} more`);
      return;
    }
    printPlayerProfile(matches[0], playerMatchLog);
  });

program
  .command("coach")
  .argument("<name>", 'team name (the data has no coach names; e.g. "Russia")')
  .description("Show a coach's profile, match history, and proxy ratings (looked up by team name).")
  .action((name) => {
    const { coaches } = loadRatings();
    const q = normalizeText(name);
    const matches = coaches.filter((c) => normalizeText(c.name).includes(q));

    if (matches.length === 0) {
      console.log(
        `No coach found for team "${name}". Coaches are looked up by team name, e.g. coach "Russia".`
      );
      return;
    }
    if (matches.length > 1) {
      console.log(`Multiple coaches match "${name}" — please be more specific:`);
      for (const c of matches) {
        console.log(`  - ${c.name} (team: ${c.team || "Unknown"})`);
      }
      return;
    }
    printCoachProfile(matches[0], null);
  });

program
  .command("leaderboard")
  .description("Print a ranked table of players or coaches.")
  .requiredOption("--role <role>", "player or coach")
  .option("--top <N>", "number of rows to show", "10")
  .option("--position <X>", "filter players by position (player role only)")
  .action((opts) => {
    const role = String(opts.role).toLowerCase();
    const top = Math.max(1, Number.parseInt(opts.top, 10) || 10);
    const data = loadRatings();

    if (role === "player") {
      let rows = data.players;
      if (opts.position) {
        const pos = opts.position.toLowerCase();
        rows = rows.filter((p) => p.position.toLowerCase() === pos);
      }
      rows = rows
        .slice()
        .sort((a, b) => b.overallRating - a.overallRating)
        .slice(0, top)
        .map((p, i) => ({
          rank: i + 1,
          name: p.name,
          position: p.position,
          team: p.team,
          overall: p.overallRating,
          distribution: p.distribution,
          attacking: p.attackingThreat,
          defensive: p.defensive,
          involvement: p.involvement,
          matches: p.numMatches,
        }));
      if (rows.length === 0) {
        console.log("No players match that filter.");
        return;
      }
      console.table(rows);
    } else if (role === "coach") {
      const rows = data.coaches
        .slice()
        .sort((a, b) => b.overallRating - a.overallRating)
        .slice(0, top)
        .map((c, i) => ({
          rank: i + 1,
          name: c.name,
          team: c.team,
          overall: c.overallRating,
          results: c.resultsScore,
          consistency: c.consistencyScore === null ? "n/a" : c.consistencyScore,
          matches: c.numMatches,
        }));
      console.table(rows);
    } else {
      console.log(`Unknown role "${opts.role}". Use --role player or --role coach.`);
    }
  });

program.parseAsync(process.argv);
