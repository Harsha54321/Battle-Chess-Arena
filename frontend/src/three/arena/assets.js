import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { PIECE_HEIGHT } from "./pieces.js";

/**
 * Drop-in model slots. If `public/arena/manifest.json` lists a file for a piece, that model replaces
 * the built-in armour warrior. Missing manifest or file = the built-in piece is used. See public/arena/README.md.
 */
const KEYS = { p: "pawn", r: "rook", n: "knight", b: "bishop", q: "queen", k: "king" };

export async function loadArenaAssets() {
  const base = `${import.meta.env.BASE_URL || "/"}arena/`;
  let manifest;
  try {
    const response = await fetch(`${base}manifest.json`, { cache: "no-cache" });
    if (!response.ok) return { pieces: {} };
    manifest = await response.json();
  } catch {
    return { pieces: {} };
  }
  const loader = new GLTFLoader();
  const pieces = {};
  const tint = manifest.tint || {};
  await Promise.all(Object.entries(KEYS).map(async ([letter, name]) => {
    const file = manifest.pieces?.[name];
    if (!file) return;
    try {
      const gltf = await loader.loadAsync(`${base}${file}`);
      pieces[letter] = { scene: gltf.scene, tint, yaw: manifest.yaw?.[name] || 0, scale: manifest.scale?.[name] || 1 };
    } catch (error) {
      console.warn(`Arena model ${file} could not be loaded; using the built-in ${name}.`, error);
    }
  }));
  return { pieces, rooms: manifest.rooms || {} };
}

/** Clones a loaded model, fits it to the piece height on its base, and tints it for white or black. */
export function instantiateModel(slot, type, side) {
  const root = slot.scene.clone(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const target = PIECE_HEIGHT[type] * slot.scale;
  const factor = size.y > 0 ? target / size.y : 1;
  const wrapper = new THREE.Group();
  root.scale.multiplyScalar(factor);
  const fitted = new THREE.Box3().setFromObject(root);
  const centre = fitted.getCenter(new THREE.Vector3());
  root.position.set(-centre.x, -fitted.min.y, -centre.z);
  root.rotation.y = slot.yaw;
  wrapper.add(root);
  const color = side === "w" ? slot.tint.white || "#efe6d2" : slot.tint.black || "#2a2420";
  root.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
    const material = node.material.clone();
    if (slot.tint.mode !== "keep") {
      material.color = new THREE.Color(color);
      material.map = null;
      material.roughness = side === "w" ? 0.45 : 0.35;
      material.metalness = side === "w" ? 0.15 : 0.35;
    }
    node.material = material;
  });
  return wrapper;
}
