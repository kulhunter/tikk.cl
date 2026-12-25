import test from "node:test";
import assert from "node:assert/strict";
import { parseBBox, buildOverpassQuery } from "../src/open-map.js";

test("accepts a small valid geographic bounding box", () => {
  assert.deepEqual(parseBBox("-33.46,-70.67,-33.44,-70.64"), {
    south: -33.46, west: -70.67, north: -33.44, east: -70.64
  });
});

test("rejects malformed, inverted and oversized bounding boxes", () => {
  for (const value of ["", "1,2,3", "north,2,3,4", "4,3,2,1", "-90,0,-89,1", "-33,-71,-32,0"]) {
    assert.equal(parseBBox(value), null, value);
  }
});

test("builds a query for real buildings, roads and visitor places", () => {
  const query = buildOverpassQuery({ south: -33.46, west: -70.67, north: -33.44, east: -70.64 });
  assert.match(query, /building/);
  assert.match(query, /highway/);
  assert.match(query, /tourism/);
  assert.match(query, /historic/);
  assert.match(query, /geom 1500/);
});
