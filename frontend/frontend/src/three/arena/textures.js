import * as THREE from "three";

// Small procedural textures so the arena needs no image files. All are generated once per stage.
function canvas(size) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  return [c, c.getContext("2d")];
}

function finish(c, { repeat = true, srgb = true } = {}) {
  const texture = new THREE.CanvasTexture(c);
  if (repeat) { texture.wrapS = THREE.RepeatWrapping; texture.wrapT = THREE.RepeatWrapping; }
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

let s = 11;
const rand = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };

/** Brick/stone blocks: covers 2.2 x 2.2 world units (two blocks wide, four rows). */
export function makeStoneTexture() {
  const [c, g] = canvas(512);
  g.fillStyle = "#7d7873";
  g.fillRect(0, 0, 512, 512);
  const rows = 4;
  const h = 512 / rows;
  const w = 256;
  for (let r = 0; r < rows; r += 1) {
    const offset = r % 2 ? w / 2 : 0;
    for (let i = -1; i < 3; i += 1) {
      const x = i * w + offset;
      const v = 150 + rand() * 70;
      g.fillStyle = `rgb(${v},${v - 4},${v - 10})`;
      g.fillRect(x + 3, r * h + 3, w - 6, h - 6);
      for (let k = 0; k < 80; k += 1) {
        const a = rand() * 0.18;
        g.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
        g.fillRect(x + 3 + rand() * (w - 8), r * h + 3 + rand() * (h - 8), 2 + rand() * 9, 1 + rand() * 5);
      }
    }
  }
  g.strokeStyle = "rgba(0,0,0,0.55)";
  g.lineWidth = 5;
  for (let r = 0; r <= rows; r += 1) { g.beginPath(); g.moveTo(0, r * h); g.lineTo(512, r * h); g.stroke(); }
  for (let r = 0; r < rows; r += 1) {
    const offset = r % 2 ? w / 2 : 0;
    for (let i = 0; i < 3; i += 1) { g.beginPath(); g.moveTo(i * w + offset, r * h); g.lineTo(i * w + offset, (r + 1) * h); g.stroke(); }
  }
  return finish(c);
}

/** Pale veined marble; the board tints it dark or light through vertex colours. */
export function makeMarbleTexture() {
  const [c, g] = canvas(512);
  g.fillStyle = "#f2f0ec";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 38; i += 1) {
    g.strokeStyle = `rgba(${40 + rand() * 40},${40 + rand() * 40},${50 + rand() * 40},${0.08 + rand() * 0.22})`;
    g.lineWidth = 0.6 + rand() * 2.4;
    g.beginPath();
    let x = rand() * 512;
    let y = rand() * 512;
    g.moveTo(x, y);
    for (let k = 0; k < 6; k += 1) {
      const nx = x + (rand() - 0.3) * 120;
      const ny = y + (rand() - 0.5) * 120;
      g.quadraticCurveTo((x + nx) / 2 + (rand() - 0.5) * 60, (y + ny) / 2 + (rand() - 0.5) * 60, nx, ny);
      x = nx; y = ny;
    }
    g.stroke();
  }
  return finish(c);
}

export function makeWoodTexture() {
  const [c, g] = canvas(256);
  g.fillStyle = "#6b4a2c";
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 70; i += 1) {
    g.strokeStyle = `rgba(${20 + rand() * 30},${10 + rand() * 20},0,${0.1 + rand() * 0.25})`;
    g.lineWidth = 1 + rand() * 3;
    const y = rand() * 256;
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(80, y + (rand() - 0.5) * 12, 170, y + (rand() - 0.5) * 12, 256, y);
    g.stroke();
  }
  return finish(c);
}

/** White at the bottom fading to transparent at the top; tinted per use. */
export function makeBeamTexture() {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 64;
  const g = c.getContext("2d");
  const gradient = g.createLinearGradient(0, 64, 0, 0);
  gradient.addColorStop(0, "rgba(255,255,255,0.95)");
  gradient.addColorStop(0.35, "rgba(255,255,255,0.35)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gradient;
  g.fillRect(0, 0, 4, 64);
  return finish(c, { repeat: false });
}

/** Soft round glow used for the spark particles. */
export function makeSparkTexture() {
  const c = document.createElement("canvas");
  c.width = 32;
  c.height = 32;
  const g = c.getContext("2d");
  const gradient = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.4, "rgba(255,255,255,0.5)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gradient;
  g.fillRect(0, 0, 32, 32);
  return finish(c, { repeat: false });
}
