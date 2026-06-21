import { test } from "node:test";
import assert from "node:assert/strict";
import { computeTeamMinutes, computeMatchMinutes, durationToMinutes } from "../src/minutes.js";

// A synthetic team: 2 starters + 2 bench players, one substitution.
function regularTeam() {
  return {
    formation: {
      lineup: [{ playerId: 1 }, { playerId: 2 }],
      bench: [{ playerId: 3 }, { playerId: 4 }],
      substitutions: [{ playerIn: 3, playerOut: 2, minute: 60 }],
    },
  };
}

test("durationToMinutes maps the match-length string", () => {
  assert.equal(durationToMinutes("Regular"), 90);
  assert.equal(durationToMinutes("ExtraTime"), 120);
  assert.equal(durationToMinutes("Penalties"), 120);
  assert.equal(durationToMinutes(undefined), 90);
});

test("starter who plays the whole match logs full minutes", () => {
  const m = computeTeamMinutes(regularTeam(), 90);
  assert.equal(m.get(1), 90);
});

test("starter subbed off stops at the sub minute", () => {
  const m = computeTeamMinutes(regularTeam(), 90);
  assert.equal(m.get(2), 60);
});

test("bench player subbed on plays from the sub minute to full time", () => {
  const m = computeTeamMinutes(regularTeam(), 90);
  assert.equal(m.get(3), 30); // 90 - 60
});

test("bench player who never came on did not play (omitted)", () => {
  const m = computeTeamMinutes(regularTeam(), 90);
  assert.equal(m.has(4), false);
});

test("extra-time match extends full-match minutes to 120", () => {
  const team = {
    formation: {
      lineup: [{ playerId: 10 }],
      bench: [{ playerId: 11 }],
      substitutions: [{ playerIn: 11, playerOut: 10, minute: 70 }],
    },
  };
  const m = computeTeamMinutes(team, 120);
  assert.equal(m.get(10), 70); // subbed off at 70
  assert.equal(m.get(11), 50); // 120 - 70
});

test("a player subbed on and later subbed off plays the interval", () => {
  const team = {
    formation: {
      lineup: [{ playerId: 1 }],
      bench: [{ playerId: 2 }],
      substitutions: [
        { playerIn: 2, playerOut: 1, minute: 50 },
        { playerIn: 99, playerOut: 2, minute: 80 },
      ],
    },
  };
  const m = computeTeamMinutes(team, 90);
  assert.equal(m.get(2), 30); // 80 - 50
});

test("computeMatchMinutes merges both teams using the match duration", () => {
  const match = {
    duration: "Regular",
    teamsData: {
      100: regularTeam(),
      200: {
        formation: {
          lineup: [{ playerId: 5 }],
          bench: [],
          substitutions: [],
        },
      },
    },
  };
  const m = computeMatchMinutes(match);
  assert.equal(m.get(1), 90);
  assert.equal(m.get(5), 90);
});
