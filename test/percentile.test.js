import { test } from "node:test";
import assert from "node:assert/strict";
import { percentile } from "../src/utils.js";

test("percentile = (count <= v) / n * 100", () => {
  const arr = [10, 20, 30, 40];
  // 3 of 4 elements are <= 30 -> 75
  assert.equal(percentile(arr, 30), 75);
  // all elements <= 40 -> 100
  assert.equal(percentile(arr, 40), 100);
  // 1 of 4 <= 10 -> 25
  assert.equal(percentile(arr, 10), 25);
});

test("percentile with a value below the range is 0", () => {
  assert.equal(percentile([1, 2, 3], 0), 0);
});

test("percentile with all ties at the value is 100", () => {
  assert.equal(percentile([5, 5, 5], 5), 100);
});

test("percentile on an empty array is 0", () => {
  assert.equal(percentile([], 5), 0);
});
