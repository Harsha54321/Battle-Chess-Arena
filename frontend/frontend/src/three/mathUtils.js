// Pure helpers for the 3D arena. No three.js import here so they can be unit
// tested in plain Node (see logic.test.mjs).

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (t) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };
export const easeOutCubic = (t) => 1 - (1 - clamp(t, 0, 1)) ** 3;
export const easeInOutCubic = (t) => {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - ((-2 * x + 2) ** 3) / 2;
};

/** Shortest signed angle from `from` to `to` (radians). */
export function angleDelta(from, to) {
  let delta = (to - from) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const scale = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const length = (a) => Math.hypot(a.x, a.y, a.z);

/**
 * Two-bone inverse kinematics (shoulder -> elbow -> hand, or hip -> knee -> foot).
 * `pole` is the direction the elbow/knee should bend towards.
 * Returns { elbow, hand, reached } where `hand` is clamped to the limb's reach.
 */
export function solveTwoBone(origin, target, lenA, lenB, pole) {
  const toTarget = sub(target, origin);
  const rawDistance = length(toTarget);
  const axis = rawDistance > 1e-6 ? scale(toTarget, 1 / rawDistance) : { x: 0, y: -1, z: 0 };
  const minReach = Math.abs(lenA - lenB) + 1e-4;
  const maxReach = lenA + lenB - 1e-4;
  const distance = clamp(rawDistance, minReach, maxReach);
  const hand = add(origin, scale(axis, distance));

  const along = (lenA * lenA - lenB * lenB + distance * distance) / (2 * distance);
  const height = Math.sqrt(Math.max(0, lenA * lenA - along * along));

  let bend = sub(pole, scale(axis, dot(pole, axis)));
  let bendLength = length(bend);
  if (bendLength < 1e-5) {
    // Pole is parallel to the limb: pick any perpendicular direction.
    const helper = Math.abs(axis.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
    bend = sub(helper, scale(axis, dot(helper, axis)));
    bendLength = length(bend);
  }
  bend = scale(bend, 1 / bendLength);

  const elbow = add(add(origin, scale(axis, along)), scale(bend, height));
  return { elbow, hand, reached: rawDistance <= maxReach };
}

/** Distance from `origin` to `target` (helper for lean calculations). */
export function distance3(a, b) {
  return length(sub(a, b));
}
