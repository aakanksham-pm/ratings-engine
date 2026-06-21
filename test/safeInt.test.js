import { test } from "node:test";
import assert from "node:assert/strict";
import { safeInt } from "../src/utils.js";

test("safeInt treats the literal string 'null' as 0", () => {
  assert.equal(safeInt("null"), 0);
  assert.equal(safeInt("NULL"), 0);
});

test("safeInt treats missing/empty values as 0", () => {
  assert.equal(safeInt(undefined), 0);
  assert.equal(safeInt(null), 0);
  assert.equal(safeInt(""), 0);
  assert.equal(safeInt("   "), 0);
});

test("safeInt parses numeric strings", () => {
  assert.equal(safeInt("0"), 0);
  assert.equal(safeInt("1"), 1);
  assert.equal(safeInt("27"), 27);
});

test("safeInt handles real numbers and garbage", () => {
  assert.equal(safeInt(3), 3);
  assert.equal(safeInt(2.9), 2);
  assert.equal(safeInt("abc"), 0);
  assert.equal(safeInt(NaN), 0);
});
