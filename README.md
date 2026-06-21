# ratings-engine

A small Node.js CLI that turns the Wyscout World Cup 2018 match-event data into
explainable football ratings for players and coaches.

It computes per-90-minute rates from raw event counts, ranks each player against
position peers (percentile-based, so a center-back isn't judged like a striker),
and produces one overall rating plus four dimension scores per player. Coach
ratings are a deliberate team-outcome proxy (no coach-level events exist in the
data) and are flagged as such.

No machine learning, no opaque scoring, and no network calls. Everything is
derived from named, countable actions.

## Requirements

- Node.js v18 or newer
- The four source files already on disk under the repo-root `raw_data/` folder:
  - `players.json`
  - `teams.json`
  - `matches.zip` (or pre-extracted `matches/matches_World_Cup.json`)
  - `events.zip` (or pre-extracted `events/events_World_Cup.json`)

The tool reads from `raw_data/` directly. It will not download anything.

## Install

```bash
cd ratings-engine
npm install
```

To use the `ratings-engine` command globally:

```bash
npm link
ratings-engine build
```

If you prefer not to link, every command works via the fallback form:

```bash
node bin/cli.js build
```

## Usage

Build the ratings (run this first — it parses the data and writes the CSVs):

```bash
ratings-engine build
# or: node bin/cli.js build
```

Look up a player (case-insensitive substring match on name):
**Use the short name of the player from the . Note: if the player never played data won't return

```bash
ratings-engine player "Modric"
```

Look up a coach by TEAM NAME (the Wyscout data has no coach names, so coaches are
identified by the national team they manage):

```bash
ratings-engine coach "Russia"
ratings-engine coach "France"
```

Leaderboards:

```bash
ratings-engine leaderboard --role player --top 10
ratings-engine leaderboard --role player --top 10 --position Forward
ratings-engine leaderboard --role coach --top 10
```

## Output

`ratings-engine build` writes three CSVs to `data/output/`:

- `player_ratings.csv` — tournament rating per player (dimensions + overall).
- `coach_ratings.csv` — proxy rating per coach, keyed by team (one coach per national team).
- `player_match_log.csv` — per-match scores that feed the trend view.

## Rating logic (summary)

Player dimensions, each a per-90 rate ranked by percentile against same-position
peers across the tournament:

- **Distribution** — passes per 90 mins 
- **Attacking Threat** — (shots + goals + assists) per 90
- **Defensive Contribution** — duels per 90
- **Involvement** — (passes + duels + other on-the-ball actions) per 90

Overall player rating = equal-weighted average of the four (weights live in
`src/config.js`).

Coach dimensions across their matches (coaches are identified by their team, since
the dataset has no coach-level identity, so you look them up by team name):

- **Results** — points per game + goal difference, percentile-ranked
- **Consistency** — inverse variance of per-match result score (null for coaches
  with a single match)

Overall coach rating = average of the available dimensions. The profile trend
uses a recency-weighted rolling rating (`weight = 0.6 ^ matchesAgo`).

## Tests

```bash
npm test
# or: node --test
```

Covers the minutes-played calculation, the percentile helper, and `safeInt`
coercion of the dataset's inconsistent `"null"` / `"0"` string fields.
