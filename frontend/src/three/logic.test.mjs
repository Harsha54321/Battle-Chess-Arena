// Run with: node --test src/three/logic.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { angleDelta, distance3, solveTwoBone } from "./mathUtils.js";
import { flaggedColor, formatClock, remainingMs } from "./clockMath.js";

test("two-bone IK keeps bone lengths and reaches reachable targets", () => {
  const origin = { x: 0, y: 1, z: 0 };
  const target = { x: 0.3, y: 0.7, z: -0.4 };
  const { elbow, hand, reached } = solveTwoBone(origin, target, 0.35, 0.34, { x: 0, y: -1, z: 0 });
  assert.ok(reached);
  assert.ok(Math.abs(distance3(origin, elbow) - 0.35) < 1e-6);
  assert.ok(Math.abs(distance3(elbow, hand) - 0.34) < 1e-6);
  assert.ok(distance3(hand, target) < 1e-9);
});

test("two-bone IK clamps unreachable targets along the same direction", () => {
  const origin = { x: 0, y: 1, z: 0 };
  const { hand, reached } = solveTwoBone(origin, { x: 0, y: 1, z: -5 }, 0.3, 0.3, { x: 0, y: -1, z: 0 });
  assert.equal(reached, false);
  assert.ok(hand.z < 0 && hand.z > -0.61);
  assert.ok(Math.abs(hand.y - 1) < 1e-9);
});

test("two-bone IK bends the elbow towards the pole", () => {
  const { elbow } = solveTwoBone({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: -0.5 }, 0.3, 0.3, { x: 0, y: -1, z: 0 });
  assert.ok(elbow.y < 1);
  const parallel = solveTwoBone({ x: 0, y: 1, z: 0 }, { x: 0, y: 0.5, z: 0 }, 0.3, 0.3, { x: 0, y: -1, z: 0 });
  assert.ok(Number.isFinite(parallel.elbow.x) && Number.isFinite(parallel.elbow.z));
});

test("angleDelta takes the short way round", () => {
  assert.ok(Math.abs(angleDelta(3, -3) - (2 * Math.PI - 6)) < 1e-9);
  assert.ok(Math.abs(angleDelta(0, Math.PI / 2) - Math.PI / 2) < 1e-9);
});

test("clock counts down only for the running side and honours delay", () => {
  const snap = { white_ms: 60000, black_ms: 50000, running: "b", delay_ms: 0, awaiting_press: "" };
  assert.equal(remainingMs(snap, "w", 0, 5000), 60000);
  assert.equal(remainingMs(snap, "b", 0, 5000), 45000);
  assert.equal(remainingMs({ ...snap, delay_ms: 2000 }, "b", 0, 1000), 50000);
  assert.equal(remainingMs(snap, "b", 0, 90000), 0);
});

test("clock formatting and flagging", () => {
  assert.equal(formatClock(600000), "10:00");
  assert.equal(formatClock(61000), "1:01");
  assert.equal(formatClock(7400), "0:07.4");
  assert.equal(formatClock(-5), "0:00.0");
  const snap = { white_ms: 1000, black_ms: 1000, running: "w", delay_ms: 0 };
  assert.equal(flaggedColor(snap, 0, 500), null);
  assert.equal(flaggedColor(snap, 0, 1500), "w");
  assert.equal(flaggedColor({ ...snap, running: "" }, 0, 9999), null);
});
