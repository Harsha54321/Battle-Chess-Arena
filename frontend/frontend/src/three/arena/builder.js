import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Bakes many primitive shapes into a few merged geometries ("buckets"), one per material.
 * Colours are stored as a vertex attribute so one material can serve every colour.
 * The API (push / pop / T / Rx / S / box ...) is a small matrix stack, like a turtle.
 */
const cache = new Map();
const cached = (key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};
export function disposeBuilderCache() {
  cache.forEach((geometry) => geometry.dispose());
  cache.clear();
}

const TORUS_THICKNESS = (r) => (r >= 0.95 ? 0.07 : r >= 0.55 ? 0.12 : r >= 0.35 ? 0.15 : r >= 0.15 ? 0.1 : r >= 0.08 ? 0.12 : r);
const m4 = () => new THREE.Matrix4();

export class GeoBuilder {
  constructor(blockSize = 2.2) {
    this.blockSize = blockSize;
    this.parts = new Map(); // bucket -> [BufferGeometry]
    this.stack = [m4()];
    this.tmpQuat = new THREE.Quaternion();
  }

  get m() { return this.stack[this.stack.length - 1]; }
  push() { this.stack.push(this.m.clone()); return this; }
  pop() { this.stack.pop(); return this; }
  mul(matrix) { this.m.multiply(matrix); return this; }
  T(x, y, z) { return this.mul(m4().makeTranslation(x, y, z)); }
  Rx(a) { return this.mul(m4().makeRotationX(a)); }
  Ry(a) { return this.mul(m4().makeRotationY(a)); }
  Rz(a) { return this.mul(m4().makeRotationZ(a)); }
  S(x, y = x, z = x) { return this.mul(m4().makeScale(x, y, z)); }

  bucketFor(o = {}) {
    if (o.pass === "glow") return "glow";
    if (o.em > 0) return "emis";
    if (o.tex === 1) return "stone";
    if (o.tex === 2) return "marble";
    if (o.tex === 3) return "wood";
    if (o.tex === 4 || o.spec >= 0.5) return "metal";
    return "matte";
  }

  /** Adds a (cloned) geometry with the current matrix. `uv` = [uScale, vScale] multipliers. */
  add(geometry, color, o = {}, uv = null) {
    const g = geometry.clone();
    const position = g.getAttribute("position");
    const count = position.count;
    const emissive = o.em > 0 ? Math.min(3, 0.35 + o.em * 0.55) : 1;
    const glowAlpha = o.pass === "glow" ? (o.a ?? 1) : 1;
    const k = o.pass === "glow" ? (o.em ?? 1) * glowAlpha : emissive;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      colors[i * 3] = color[0] * k;
      colors[i * 3 + 1] = color[1] * k;
      colors[i * 3 + 2] = color[2] * k;
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    if (!g.getAttribute("uv")) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    if (uv) {
      const attribute = g.getAttribute("uv");
      for (let i = 0; i < attribute.count; i += 1) attribute.setXY(i, attribute.getX(i) * uv[0], attribute.getY(i) * uv[1]);
    }
    g.applyMatrix4(this.m);
    const bucket = this.bucketFor(o);
    if (!this.parts.has(bucket)) this.parts.set(bucket, []);
    this.parts.get(bucket).push(g);
    return this;
  }

  scaleOf() {
    const e = this.m.elements;
    return [Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10])];
  }

  box(color, o) {
    const [sx, sy, sz] = this.scaleOf();
    const b = this.blockSize;
    const g = cached("box", () => new THREE.BoxGeometry(1, 1, 1));
    // BoxGeometry faces: +x -x +y -y +z -z, four vertices each.
    const clone = g.clone();
    const attribute = clone.getAttribute("uv");
    const sizes = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
    for (let face = 0; face < 6; face += 1) {
      for (let v = 0; v < 4; v += 1) {
        const i = face * 4 + v;
        attribute.setXY(i, (attribute.getX(i) * sizes[face][0]) / b, (attribute.getY(i) * sizes[face][1]) / b);
      }
    }
    return this.add(clone, color, o);
  }

  sph(color, o) {
    return this.add(cached("sph", () => new THREE.SphereGeometry(1, 24, 16)), color, o);
  }

  cyl(color, o, rt = 1, rb = 1) {
    const g = cached(`cyl${rt}_${rb}`, () => {
      const geometry = new THREE.CylinderGeometry(rt, rb, 1, 28, 1);
      geometry.translate(0, 0.5, 0);
      return geometry;
    });
    const [sx, sy, sz] = this.scaleOf();
    const circumference = Math.PI * 2 * Math.max(sx, sz) * ((rt + rb) / 2 || 1);
    return this.add(g, color, o, [circumference / this.blockSize, sy / this.blockSize]);
  }

  cone(color, o) {
    return this.cyl(color, o, 0.001, 1);
  }

  lathe(profile, color, o, seg = 28) {
    const points = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0005, r), y));
    return this.add(new THREE.LatheGeometry(points, seg), color, o);
  }

  /** Same call shape as the concept renderer: R = 1, r picks a tube thickness relative to the current scale. */
  torus(R, r, color, o) {
    const [sx, sy, sz] = this.scaleOf();
    const horizontal = (sx + sz) / 2;
    const tube = TORUS_THICKNESS(r);
    const g = cached(`tor${tube}`, () => {
      const geometry = new THREE.TorusGeometry(1, tube, 10, 36);
      geometry.rotateX(Math.PI / 2);
      return geometry;
    });
    // Make the tube round even when the ring is squashed vertically.
    this.push().S(1, horizontal / (sy || 1), 1);
    this.add(g, color, o);
    return this.pop();
  }

  /** Cylinder-ish limb from point a to point b, radius r0 at a and r1 at b. */
  limb(a, b, r0, r1, color, o) {
    const from = new THREE.Vector3(...a);
    const to = new THREE.Vector3(...b);
    const direction = to.clone().sub(from);
    const length = direction.length() || 1e-4;
    this.tmpQuat.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    const g = cached(`limb${r1}_${r0}`, () => {
      const geometry = new THREE.CylinderGeometry(r1, r0, 1, 14, 1);
      geometry.translate(0, 0.5, 0);
      return geometry;
    });
    this.push();
    this.mul(m4().compose(from, this.tmpQuat, new THREE.Vector3(1, length, 1)));
    this.add(g, color, o);
    return this.pop();
  }

  /** One merged BufferGeometry per bucket. */
  build() {
    const out = {};
    this.parts.forEach((list, bucket) => {
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      if (merged) {
        merged.computeBoundingSphere();
        out[bucket] = merged;
      }
    });
    this.parts.clear();
    return out;
  }
}
