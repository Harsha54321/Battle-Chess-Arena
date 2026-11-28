import * as THREE from "three";
import { Chess } from "chess.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { clamp, easeInOutCubic, easeOutCubic, lerp } from "../mathUtils.js";
import { sfx } from "../sfx.js";
import { disposeBuilderCache } from "./builder.js";
import { PIECE_HEIGHT, disposePieceGeometry, pieceGeometry } from "./pieces.js";
import { TRAY_Y, buildHall } from "./room.js";
import { instantiateModel, loadArenaAssets } from "./assets.js";
import { makeBeamTexture, makeMarbleTexture, makeSparkTexture, makeStoneTexture, makeWoodTexture } from "./textures.js";

const CANCELLED = Symbol("cancelled");
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

export const CAMERA_MODES = ["auto", "eye", "top", "orbit", "player", "wide"];

/** World position (square = 1 unit, white at +z, board top at y = 0) of a square like "e4". */
export function squarePosition(square, target = new THREE.Vector3()) {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  return target.set(file - 3.5, 0, 3.5 - rank);
}

/** The square under a world point on the board, or null. */
function squareAt(x, z) {
  const file = Math.floor(x + 4);
  const rankIndex = Math.floor(4 - z);
  if (file < 0 || file > 7 || rankIndex < 0 || rankIndex > 7) return null;
  return `${String.fromCharCode(97 + file)}${rankIndex + 1}`;
}

/**
 * The 3D battle arena: a giant board in a hall, armour warriors as pieces, a camera director
 * (piece-eye, top, orbit, cinematic), move animations and input. React feeds it plain data and it
 * reports clicks back through callbacks. It never talks to the server.
 */
export class ArenaStage {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.cb = callbacks;
    this.disposed = false;
    this.me = "w";
    this.vsAi = false;
    this.interactive = false;
    this.theme = "hall";
    this.quality = window.innerWidth < 900 || (navigator.hardwareConcurrency || 8) <= 4 ? "low" : "high";

    const renderer = new THREE.WebGLRenderer({ antialias: this.quality === "high", powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality === "low" ? 1.5 : 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = Number(new URLSearchParams(window.location.search).get("exposure")) || 1.15;
    renderer.domElement.className = "arena3d-canvas";
    renderer.domElement.style.touchAction = "none";
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(46, 1, 0.05, 260);
    this.textures = {
      stone: makeStoneTexture(),
      marble: makeMarbleTexture(),
      wood: makeWoodTexture(),
      beam: makeBeamTexture(),
      spark: makeSparkTexture(),
    };
    this.materials = this.makeMaterials();
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environmentIntensity = 0.35;
      pmrem.dispose();
    } catch {
      // Reflections are a nicety; the scene still renders without them.
    }

    this.buildRoom();
    this.pieceLayer = new THREE.Group();
    this.scene.add(this.pieceLayer);
    this.buildPickPlane();
    this.buildFx();

    this.chess = new Chess();
    this.pieces = new Map(); // square -> piece group
    this.captured = []; // groups resting on the side platforms
    this.plannedSan = [];
    this.trayCount = { w: 0, b: 0 };
    this.lastMove = null;
    this.checkSquare = null;
    this.highlightState = { selected: null, targets: [] };
    this.hoverSquare = null;
    this.generation = 0;
    this.introGen = 0;
    this.pending = 0;
    this.speed = 1;
    this.queue = Promise.resolve();
    this.ready = Promise.resolve();
    this.resolveReady = null;
    this.tweens = [];
    this.phase = "seated";
    this.clockSnap = null;
    this.models = { pieces: {} };
    this.shake = 0;

    this.setupCamera();
    this.buildFromMoves([]);
    this.bindEvents();

    this.lastFrame = performance.now();
    this.raf = requestAnimationFrame(this.loop);
    this.handleResize();
    this.loadModels();
  }

  // ---------------------------------------------------------------- setup

  makeMaterials() {
    const std = (extra) => new THREE.MeshStandardMaterial({ vertexColors: true, ...extra });
    return {
      stone: std({ map: this.textures.stone, roughness: 0.92, metalness: 0 }),
      marble: std({ map: this.textures.marble, roughness: 0.3, metalness: 0.05 }),
      wood: std({ map: this.textures.wood, roughness: 0.75, metalness: 0 }),
      metal: std({ roughness: 0.38, metalness: 0.78 }),
      matte: std({ roughness: 0.78, metalness: 0.05 }),
      emis: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
      glow: new THREE.MeshBasicMaterial({
        vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0.55,
      }),
    };
  }

  /** Builds a mesh group from merged bucket geometries. Static pieces of the room do not cast shadows. */
  meshesFromBuckets(buckets, { cast = false, receive = true } = {}) {
    const group = new THREE.Group();
    Object.entries(buckets).forEach(([bucket, geometry]) => {
      const mesh = new THREE.Mesh(geometry, this.materials[bucket] || this.materials.matte);
      const light = bucket === "emis" || bucket === "glow";
      mesh.castShadow = cast && !light;
      mesh.receiveShadow = receive && !light;
      if (bucket === "glow") mesh.renderOrder = 5;
      group.add(mesh);
    });
    return group;
  }

  buildRoom() {
    const hall = buildHall();
    this.roomGeometry = hall.geometry;
    const env = hall.env;
    this.scene.background = new THREE.Color(...env.fog);
    this.scene.fog = new THREE.FogExp2(new THREE.Color(...env.fog).getHex(), env.fogD);
    this.room = this.meshesFromBuckets(hall.geometry);
    this.scene.add(this.room);

    this.scene.add(new THREE.HemisphereLight(0x7080b8, 0x2a1d18, 0.7));
    const moon = new THREE.DirectionalLight(0x93a8ff, 1.25);
    moon.position.set(-6, 18, 9);
    moon.target.position.set(0, 0, 0);
    const size = this.quality === "low" ? 1024 : 2048;
    moon.castShadow = true;
    moon.shadow.mapSize.set(size, size);
    const cam = moon.shadow.camera;
    cam.left = -9; cam.right = 9; cam.top = 9; cam.bottom = -9; cam.near = 1; cam.far = 50;
    moon.shadow.bias = -0.0004;
    moon.shadow.normalBias = 0.04;
    this.scene.add(moon, moon.target);
    this.moon = moon;

    // A handful of real point lights (the braziers); torches and candles are just glowing geometry.
    this.fireLights = [];
    const real = hall.lights.filter((light) => light.real).slice(0, this.quality === "low" ? 4 : 6);
    real.forEach((light) => {
      const point = new THREE.PointLight(new THREE.Color(...light.c), light.i * 7, 0, 2);
      point.position.set(...light.p);
      point.userData.base = light.i * 7;
      point.userData.phase = Math.random() * 10;
      this.scene.add(point);
      this.fireLights.push(point);
    });
  }

  buildPickPlane() {
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 8).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    plane.position.y = 0.01;
    this.scene.add(plane);
    this.pickPlane = plane;
  }

  buildFx() {
    const tileMaterial = (color, opacity) => new THREE.MeshBasicMaterial({
      color, transparent: true, opacity, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
    });
    const beamMaterial = (color) => new THREE.MeshBasicMaterial({
      color, map: this.textures.beam, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    const colors = { move: 0x26ff5a, cap: 0xff3326, sel: 0xffd24a, last: 0xffc860, check: 0xff2a1a };
    this.fxColors = colors;
    this.fxGeo = {
      tile: new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2),
      ring: new THREE.TorusGeometry(0.32, 0.035, 8, 36).rotateX(Math.PI / 2),
      ringBig: new THREE.TorusGeometry(0.42, 0.045, 8, 40).rotateX(Math.PI / 2),
      dot: new THREE.SphereGeometry(0.09, 12, 8),
    };
    // Four open side planes form a light beam of the given height.
    const beam = (height) => {
      const g = new THREE.PlaneGeometry(0.88, height);
      g.translate(0, height / 2, 0);
      return g;
    };
    this.fxGeo.beamLow = beam(1.3);
    this.fxGeo.beamHigh = beam(2.6);
    this.fxMat = {};
    Object.entries(colors).forEach(([key, color]) => {
      this.fxMat[key] = { tile: tileMaterial(color, key === "last" ? 0.22 : 0.34), solid: tileMaterial(color, 0.95), beam: beamMaterial(color) };
    });
    this.fxPool = [];
    this.fxRoot = new THREE.Group();
    this.scene.add(this.fxRoot);

    // Sparks: one shared point cloud, re-used for hits and landings.
    const count = 160;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.sparkData = { count, vel: new Float32Array(count * 3), life: new Float32Array(count), next: 0 };
    this.sparks = new THREE.Points(geometry, new THREE.PointsMaterial({
      size: 0.28, map: this.textures.spark, color: 0xffb060, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    }));
    this.sparks.frustumCulled = false;
    for (let i = 0; i < count; i += 1) geometry.attributes.position.setXYZ(i, 0, -999, 0);
    this.scene.add(this.sparks);
  }

  /** Light pillar + glowing tile + ring for one square. Pooled: created on demand, hidden when unused. */
  acquireMark() {
    const free = this.fxPool.find((mark) => !mark.used);
    if (free) { free.used = true; free.group.visible = true; return free; }
    const group = new THREE.Group();
    const tile = new THREE.Mesh(this.fxGeo.tile, this.fxMat.move.tile);
    const ring = new THREE.Mesh(this.fxGeo.ring, this.fxMat.move.solid);
    const dot = new THREE.Mesh(this.fxGeo.dot, this.fxMat.move.solid);
    const beams = [0, 1, 2, 3].map((i) => {
      const b = new THREE.Mesh(this.fxGeo.beamLow, this.fxMat.move.beam);
      b.position.set(Math.sin((i * Math.PI) / 2) * 0.44, 0, Math.cos((i * Math.PI) / 2) * 0.44);
      b.rotation.y = (i * Math.PI) / 2;
      return b;
    });
    tile.position.y = 0.02;
    ring.position.y = 0.05;
    dot.position.y = 0.09;
    [tile, ring, dot, ...beams].forEach((m) => { m.renderOrder = 4; });
    group.add(tile, ring, dot, ...beams);
    this.fxRoot.add(group);
    const mark = { group, tile, ring, dot, beams, used: true, kind: "move" };
    this.fxPool.push(mark);
    return mark;
  }

  styleMark(mark, kind) {
    const mat = this.fxMat[kind];
    const tall = kind !== "move";
    mark.kind = kind;
    mark.tile.material = mat.tile;
    mark.ring.material = mat.solid;
    mark.dot.material = mat.solid;
    mark.dot.visible = kind === "move";
    mark.ring.geometry = kind === "move" ? this.fxGeo.ring : this.fxGeo.ringBig;
    mark.beams.forEach((beam) => {
      beam.material = mat.beam;
      beam.geometry = tall ? this.fxGeo.beamHigh : this.fxGeo.beamLow;
      beam.visible = kind !== "last";
    });
    mark.ring.visible = kind !== "last";
  }

  setupCamera() {
    this.mode = "auto";
    this.camState = { pos: v3(0, 16, 30), look: v3(0, 3, -6), fov: 60 };
    this.orb = { az: 0, pol: 1.05, rad: 14, target: v3(0, 1, 0), spin: false };
    this.eyeYaw = 0;
    this.eyePitch = 0;
    this.eyeSquareOverride = null;
    this.director = null; // { pos, look, fov, until }
    this.introCam = null;
  }

  bindEvents() {
    const dom = this.renderer.domElement;
    this.pointers = new Map();
    this.pinchStart = 0;
    this.press = null;
    this.raycaster = new THREE.Raycaster();

    this.onPointerDown = (event) => {
      sfx.unlock();
      dom.setPointerCapture?.(event.pointerId);
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (this.pointers.size === 1) this.press = { x: event.clientX, y: event.clientY, time: performance.now(), moved: 0 };
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinchStart = Math.hypot(a.x - b.x, a.y - b.y);
        this.press = null;
      }
    };
    this.onPointerMove = (event) => {
      const previous = this.pointers.get(event.pointerId);
      if (!previous) { this.updateHover(event); return; }
      const dx = event.clientX - previous.x;
      const dy = event.clientY - previous.y;
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinchStart > 0) this.zoomBy(this.pinchStart / distance);
        this.pinchStart = distance;
        return;
      }
      if (!this.press) return;
      this.press.moved += Math.abs(dx) + Math.abs(dy);
      if (this.press.moved > 8 && this.phase === "playing") this.dragCamera(dx, dy);
    };
    this.onPointerUp = (event) => {
      const press = this.press;
      this.pointers.delete(event.pointerId);
      if (this.pointers.size < 2) this.pinchStart = 0;
      this.press = null;
      if (press && press.moved <= 8 && performance.now() - press.time < 700) this.handleClick(event);
    };
    this.onPointerCancel = (event) => { this.pointers.delete(event.pointerId); this.press = null; };
    this.onWheel = (event) => {
      event.preventDefault();
      if (this.phase === "playing") this.zoomBy(event.deltaY > 0 ? 1.08 : 0.92);
    };
    dom.addEventListener("pointerdown", this.onPointerDown);
    dom.addEventListener("pointermove", this.onPointerMove);
    dom.addEventListener("pointerup", this.onPointerUp);
    dom.addEventListener("pointercancel", this.onPointerCancel);
    dom.addEventListener("wheel", this.onWheel, { passive: false });
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

  handleResize() {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  async loadModels() {
    try {
      this.models = await loadArenaAssets();
    } catch {
      return;
    }
    if (this.disposed || !Object.keys(this.models.pieces).length) return;
    // Real models arrived after the first frame: swap every piece (and captured piece) for the new look.
    if (this.phase !== "intro") this.buildFromMoves(this.plannedSan);
  }

  // ---------------------------------------------------------------- public API

  setPlayers() { /* names are shown by the HUD */ }
  setAvatars() { /* the arena has no human avatars; the pieces are the characters */ }
  setVsAi(value) { this.vsAi = Boolean(value); }
  setInteractive(value) { this.interactive = Boolean(value); }
  setSoundEnabled(value) { sfx.setEnabled(value); }
  setClock(snapshot) { this.clockSnap = snapshot || null; }
  setTheme(name) { this.theme = name || "hall"; /* the other rooms arrive in a later step */ }
  pressClock() { return Promise.resolve(); }

  setPlayerColor(color) {
    this.me = color === "b" ? "b" : "w";
    if (this.mode === "orbit") this.orb.az = this.me === "w" ? 0 : Math.PI;
  }

  setCameraMode(mode) {
    const next = CAMERA_MODES.includes(mode) ? mode : "auto";
    if (next === "orbit" && this.mode !== "orbit") this.initOrbitFromCamera(true);
    this.mode = next;
    this.director = null;
    this.eyeYaw = 0;
    this.eyePitch = 0;
    this.cb.onCameraMode?.(this.mode);
  }

  /** Square highlights: `{ selected, targets: [{ square, capture }] }`. */
  setHighlights({ selected = null, targets = [] } = {}) {
    this.highlightState = { selected, targets };
    this.refreshFx();
  }

  /**
   * Brings the pieces in line with a list of SAN moves. New moves are animated; if the list diverges
   * from what is on the board, the position is rebuilt. `hold` hides that many trailing moves.
   */
  syncMoves(sanList, hold = 0) {
    const target = sanList.slice(0, Math.max(0, sanList.length - hold));
    const planned = this.plannedSan;
    const isExtension = planned.length <= target.length && planned.every((san, index) => san === target[index]);
    if (isExtension) {
      target.slice(planned.length).forEach((san) => {
        planned.push(san);
        this.enqueue((alive) => this.animateSan(san, alive));
      });
      return;
    }
    this.generation += 1;
    this.queue = Promise.resolve();
    this.pending = 0;
    this.plannedSan = [...target];
    this.buildFromMoves(target);
  }

  /** Pieces rise from the floor while the camera sweeps down into the play view. */
  async playIntro() {
    if (this.disposed) return;
    this.introGen += 1;
    const token = this.introGen;
    const alive = () => token === this.introGen && !this.disposed;
    this.ready = new Promise((resolve) => { this.resolveReady = resolve; });
    this.phase = "intro";
    this.cb.onPhase?.("intro");
    try {
      await this.runIntro(alive);
    } catch (error) {
      if (error !== CANCELLED) throw error;
    }
    if (token !== this.introGen) return;
    this.finishIntro();
  }

  skipIntro() {
    if (this.phase !== "intro") return;
    this.introGen += 1;
    this.finishIntro();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.generation += 1;
    this.introGen += 1;
    cancelAnimationFrame(this.raf);
    const dom = this.renderer.domElement;
    dom.removeEventListener("pointerdown", this.onPointerDown);
    dom.removeEventListener("pointermove", this.onPointerMove);
    dom.removeEventListener("pointerup", this.onPointerUp);
    dom.removeEventListener("pointercancel", this.onPointerCancel);
    dom.removeEventListener("wheel", this.onWheel);
    this.resizeObserver.disconnect();
    this.tweens.forEach((tween) => tween.reject(CANCELLED));
    this.tweens = [];
    // Piece geometries are cached and shared; everything else dies with the scene.
    this.scene.traverse((node) => {
      if (node.geometry && !node.userData.sharedGeometry && !this.isSharedGeometry(node.geometry)) node.geometry.dispose();
    });
    Object.values(this.materials).forEach((material) => material.dispose());
    Object.values(this.textures).forEach((texture) => texture.dispose());
    Object.values(this.fxMat).forEach((set) => Object.values(set).forEach((material) => material.dispose()));
    Object.values(this.fxGeo).forEach((geometry) => geometry.dispose());
    this.sparks.material.dispose();
    this.sparks.geometry.dispose();
    this.pickPlane.geometry.dispose();
    this.pickPlane.material.dispose();
    Object.values(this.roomGeometry || {}).forEach((geometry) => geometry.dispose());
    disposePieceGeometry();
    disposeBuilderCache();
    this.scene.environment?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    dom.remove();
  }

  isSharedGeometry(geometry) {
    return Boolean(geometry.userData?.shared);
  }

  // ---------------------------------------------------------------- tweens and queue

  tw(alive, duration, onUpdate, ease = easeInOutCubic) {
    const isAlive = typeof alive === "function" ? alive : () => !this.disposed;
    return new Promise((resolve, reject) => {
      this.tweens.push({ alive: isAlive, elapsed: 0, duration: Math.max(0.001, duration), onUpdate, ease, resolve, reject });
    });
  }

  runTweens(dt) {
    if (!this.tweens.length) return;
    const finished = [];
    for (const tween of this.tweens) {
      if (!tween.alive()) { finished.push([tween, "cancel"]); continue; }
      tween.elapsed += dt * this.speed;
      const t = Math.min(1, tween.elapsed / tween.duration);
      try {
        tween.onUpdate(tween.ease(t), t);
      } catch (error) {
        console.error("Arena tween failed", error);
        finished.push([tween, "cancel"]);
        continue;
      }
      if (t >= 1) finished.push([tween, "done"]);
    }
    if (finished.length) {
      this.tweens = this.tweens.filter((tween) => !finished.some(([done]) => done === tween));
      finished.forEach(([tween, outcome]) => (outcome === "done" ? tween.resolve() : tween.reject(CANCELLED)));
    }
  }

  enqueue(task) {
    const gen = this.generation;
    const alive = () => gen === this.generation && !this.disposed;
    this.pending += 1;
    this.speed = this.pending > 2 ? 2 : 1;
    this.queue = this.queue
      .then(() => this.ready)
      .then(() => (alive() ? task(alive) : null))
      .catch((error) => { if (error !== CANCELLED) console.error(error); })
      .finally(() => {
        if (gen === this.generation) this.pending = Math.max(0, this.pending - 1);
        this.speed = this.pending > 2 ? 2 : 1;
      });
    return this.queue;
  }

  // ---------------------------------------------------------------- pieces and position

  createPiece(type, color) {
    const group = new THREE.Group();
    const slot = this.models.pieces[type];
    if (slot) {
      try {
        group.add(instantiateModel(slot, type, color));
      } catch (error) {
        console.warn("Arena model could not be used", error);
      }
    }
    if (!group.children.length) {
      const buckets = pieceGeometry(type, color);
      Object.values(buckets).forEach((geometry) => { geometry.userData.shared = true; });
      group.add(this.meshesFromBuckets(buckets, { cast: true, receive: true }));
    }
    const yaw = color === "w" ? Math.PI : 0;
    group.rotation.y = yaw;
    group.userData = { type, color, isPiece: true, square: null, baseYaw: yaw };
    return group;
  }

  clearPieces() {
    this.pieceLayer.children.slice().forEach((child) => this.pieceLayer.remove(child));
    this.pieces.clear();
    this.captured = [];
    this.trayCount = { w: 0, b: 0 };
  }

  addPiece(type, color, square) {
    const piece = this.createPiece(type, color);
    squarePosition(square, piece.position);
    piece.userData.square = square;
    this.pieceLayer.add(piece);
    this.pieces.set(square, piece);
    return piece;
  }

  trayPosition(color, index, target = new THREE.Vector3()) {
    // Captured black pieces rest on the left platform (white's left), white pieces on the right.
    const side = color === "b" ? -1 : 1;
    const column = index % 3;
    const row = Math.floor(index / 3);
    return target.set(side * (6.6 + (column - 1) * 0.95), TRAY_Y, 3.6 - row * 1.0);
  }

  placeCaptured(type, color) {
    const piece = this.createPiece(type, color);
    piece.scale.setScalar(0.55);
    this.trayPosition(color, this.trayCount[color], piece.position);
    this.trayCount[color] += 1;
    this.pieceLayer.add(piece);
    this.captured.push(piece);
    return piece;
  }

  buildFromMoves(sanList) {
    this.clearPieces();
    this.chess = new Chess();
    const captured = [];
    let last = null;
    for (const san of sanList) {
      let move;
      try { move = this.chess.move(san); } catch { move = null; }
      if (!move) break;
      if (move.captured) captured.push({ type: move.captured, color: move.color === "w" ? "b" : "w" });
      last = move;
    }
    this.chess.board().forEach((row, rowIndex) => row.forEach((cell, columnIndex) => {
      if (cell) this.addPiece(cell.type, cell.color, `${String.fromCharCode(97 + columnIndex)}${8 - rowIndex}`);
    }));
    captured.forEach(({ type, color }) => this.placeCaptured(type, color));
    this.lastMove = last ? { from: last.from, to: last.to } : null;
    this.updateCheckSquare();
    this.refreshFx();
  }

  updateCheckSquare() {
    this.checkSquare = null;
    if (!this.chess.isCheck()) return;
    const turn = this.chess.turn();
    this.chess.board().forEach((row, rowIndex) => row.forEach((cell, columnIndex) => {
      if (cell && cell.type === "k" && cell.color === turn) this.checkSquare = `${String.fromCharCode(97 + columnIndex)}${8 - rowIndex}`;
    }));
  }

  refreshFx() {
    if (!this.fxPool) return;
    this.fxPool.forEach((mark) => { mark.used = false; mark.group.visible = false; });
    const put = (square, kind) => {
      const mark = this.acquireMark();
      this.styleMark(mark, kind);
      squarePosition(square, mark.group.position);
      mark.group.position.y = 0.015;
      mark.group.userData.kind = kind;
    };
    if (this.lastMove) { put(this.lastMove.from, "last"); put(this.lastMove.to, "last"); }
    const { selected, targets } = this.highlightState;
    if (selected) put(selected, "sel");
    targets.forEach((target) => put(target.square, target.capture ? "cap" : "move"));
    if (this.checkSquare) put(this.checkSquare, "check");
  }

  rebuildFromChess() {
    this.clearPieces();
    this.chess.board().forEach((row, rowIndex) => row.forEach((cell, columnIndex) => {
      if (cell) this.addPiece(cell.type, cell.color, `${String.fromCharCode(97 + columnIndex)}${8 - rowIndex}`);
    }));
    this.updateCheckSquare();
    this.refreshFx();
  }

  // ---------------------------------------------------------------- move animation

  burst(position, count = 24, speed = 3, up = 2) {
    const data = this.sparkData;
    const attribute = this.sparks.geometry.attributes.position;
    for (let n = 0; n < count; n += 1) {
      const i = data.next;
      data.next = (data.next + 1) % data.count;
      attribute.setXYZ(i, position.x, position.y, position.z);
      const angle = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      data.vel[i * 3] = Math.cos(angle) * s;
      data.vel[i * 3 + 1] = up * (0.4 + Math.random());
      data.vel[i * 3 + 2] = Math.sin(angle) * s;
      data.life[i] = 0.5 + Math.random() * 0.6;
    }
    attribute.needsUpdate = true;
  }

  updateSparks(dt) {
    const data = this.sparkData;
    const attribute = this.sparks.geometry.attributes.position;
    let changed = false;
    for (let i = 0; i < data.count; i += 1) {
      if (data.life[i] <= 0) continue;
      data.life[i] -= dt;
      if (data.life[i] <= 0) { attribute.setXYZ(i, 0, -999, 0); changed = true; continue; }
      data.vel[i * 3 + 1] -= 9 * dt;
      attribute.setXYZ(i, attribute.getX(i) + data.vel[i * 3] * dt, Math.max(0.02, attribute.getY(i) + data.vel[i * 3 + 1] * dt), attribute.getZ(i) + data.vel[i * 3 + 2] * dt);
      changed = true;
    }
    if (changed) attribute.needsUpdate = true;
  }

  async moveAlong(alive, piece, from, to, { lift = 0.9, duration = 0.6 } = {}) {
    await this.tw(alive, duration, (e) => {
      piece.position.x = lerp(from.x, to.x, e);
      piece.position.z = lerp(from.z, to.z, e);
      piece.position.y = Math.sin(e * Math.PI) * lift + lerp(from.y, to.y, e);
    }, easeInOutCubic);
  }

  async animateSan(san, alive) {
    let move;
    try { move = this.chess.move(san); } catch { move = null; }
    if (!move) { this.rebuildFromChess(); return; }
    const piece = this.pieces.get(move.from);
    if (!piece) { this.rebuildFromChess(); return; }
    const type = piece.userData.type;
    const victimSquare = move.captured ? (move.flags.includes("e") ? move.to[0] + move.from[1] : move.to) : null;
    const victim = victimSquare ? this.pieces.get(victimSquare) : null;
    const start = squarePosition(move.from);
    const end = squarePosition(move.to);

    this.pieces.delete(move.from);
    this.lastMove = null;
    this.refreshFx();
    this.directMove(move, end);
    const knight = type === "n";
    const lift = knight ? 2.1 : 0.7;

    // Castling: the rook crosses at the same time as the king.
    let rookTask = null;
    if (move.flags.includes("k") || move.flags.includes("q")) {
      const rank = move.from[1];
      const rookFrom = move.flags.includes("k") ? `h${rank}` : `a${rank}`;
      const rookTo = move.flags.includes("k") ? `f${rank}` : `d${rank}`;
      const rook = this.pieces.get(rookFrom);
      if (rook) {
        this.pieces.delete(rookFrom);
        rookTask = this.moveAlong(alive, rook, squarePosition(rookFrom), squarePosition(rookTo), { lift: 1.2, duration: 0.8 }).then(() => {
          rook.userData.square = rookTo;
          this.pieces.set(rookTo, rook);
        });
      }
    }

    sfx.place();
    await this.tw(alive, 0.25, (e) => { piece.position.y = e * 0.35; }, easeOutCubic);
    if (victim) {
      // Walk up to the enemy, strike, and let it fall; then step onto the square.
      const direction = end.clone().sub(start);
      const length = direction.length() || 1;
      direction.multiplyScalar(1 / length);
      const stop = end.clone().sub(direction.clone().multiplyScalar(Math.min(1.05, length - 0.2)));
      stop.y = 0;
      await this.moveAlong(alive, piece, start.clone().setY(piece.position.y), stop, { lift: knight ? 1.6 : 0.3, duration: 0.65 });
      const facing = Math.atan2(direction.x, direction.z);
      const yaw0 = piece.rotation.y;
      await this.tw(alive, 0.18, (e) => { piece.rotation.y = yaw0 + angleWrap(facing - yaw0) * e; });
      let hit = false;
      await this.tw(alive, 0.32, (e) => {
        const swing = Math.sin(e * Math.PI);
        piece.position.x = stop.x + direction.x * 0.45 * swing;
        piece.position.z = stop.z + direction.z * 0.45 * swing;
        piece.rotation.x = -0.5 * swing;
        if (!hit && e > 0.5) {
          hit = true;
          sfx.capture();
          this.shake = 0.35;
          const point = squarePosition(victimSquare);
          this.burst(point.setY(1.4), 36, 3.6, 3);
          this.fireImpactLight();
        }
      });
      piece.rotation.x = 0;
      this.pieces.delete(victimSquare);
      const side = victim.userData.color === "w" ? 1 : -1;
      const startVictim = victim.position.clone();
      await this.tw(alive, 0.7, (e) => {
        victim.rotation.z = side * 1.45 * e;
        victim.position.y = startVictim.y - 0.5 * e;
        victim.scale.setScalar(1 - 0.85 * e * e);
      }, easeInOutCubic);
      this.pieceLayer.remove(victim);
      this.placeCaptured(victim.userData.type, victim.userData.color).scale.setScalar(0.55);
      sfx.place();
      await this.moveAlong(alive, piece, piece.position.clone(), end.clone().setY(0.35), { lift: 0.2, duration: 0.28 });
    } else {
      await this.moveAlong(alive, piece, start.clone().setY(0.35), end.clone().setY(0.35), { lift, duration: knight ? 0.85 : 0.6 });
    }
    // Set down and face the enemy again.
    const yawNow = piece.rotation.y;
    await this.tw(alive, 0.22, (e) => {
      piece.position.y = lerp(0.35, 0, e) + Math.sin(e * Math.PI) * 0.05;
      piece.position.x = lerp(piece.position.x, end.x, e);
      piece.position.z = lerp(piece.position.z, end.z, e);
      piece.rotation.y = yawNow + angleWrap(piece.userData.baseYaw - yawNow) * e;
    }, easeOutCubic);
    squarePosition(move.to, piece.position);
    sfx.place();
    this.burst(piece.position.clone().setY(0.1), 10, 1.5, 0.6);
    piece.userData.square = move.to;
    this.pieces.set(move.to, piece);
    if (rookTask) await rookTask;

    if (move.promotion) {
      this.pieces.delete(move.to);
      this.pieceLayer.remove(piece);
      const promoted = this.addPiece(move.promotion, move.color, move.to);
      promoted.scale.setScalar(0.01);
      this.burst(promoted.position.clone().setY(1), 40, 2.8, 3.5);
      await this.tw(alive, 0.5, (e) => { promoted.scale.setScalar(Math.max(0.01, e)); }, easeOutCubic);
      promoted.scale.setScalar(1);
    }
    this.lastMove = { from: move.from, to: move.to };
    this.updateCheckSquare();
    this.refreshFx();
    this.cb.onMoveAnimated?.({ san, from: move.from, to: move.to, capture: Boolean(move.captured), check: this.chess.isCheck(), over: this.chess.isGameOver() });
  }

  fireImpactLight() {
    this.fireLights.forEach((light) => { light.userData.flash = 1; });
  }

  /** Camera reaction to a move: a quick close-up when something is captured, or when the king is threatened. */
  directMove(move, end) {
    if (this.mode !== "auto" || this.phase !== "playing") return;
    const sign = this.me === "w" ? 1 : -1;
    const important = Boolean(move.captured) || move.san.includes("+") || move.san.includes("#");
    if (!important) return;
    this.director = {
      pos: v3(end.x - 3.4, 3.4, end.z + 4.2 * sign),
      look: v3(end.x, 1.1, end.z),
      fov: 40,
      until: performance.now() + 2600,
    };
  }

  // ---------------------------------------------------------------- camera

  presetGoal(mode, now) {
    const sign = this.me === "w" ? 1 : -1;
    const t = now / 1000;
    switch (mode) {
      case "top": return { pos: v3(0, 16.5, 5.2 * sign), look: v3(0, 0, 0.2 * sign), fov: 40 };
      case "wide": return { pos: v3(0, 8.5, 19 * sign), look: v3(0, 4.5, -8 * sign), fov: 55 };
      case "player": return { pos: v3(0, 6.2, 12.4 * sign), look: v3(0, 0.7, 0.4 * sign), fov: 46 };
      case "orbit": {
        if (this.orb.spin) this.orb.az += 0.0035;
        const { az, pol, rad, target } = this.orb;
        return {
          pos: v3(target.x + rad * Math.sin(pol) * Math.sin(az), target.y + rad * Math.cos(pol), target.z + rad * Math.sin(pol) * Math.cos(az)),
          look: target.clone(),
          fov: 46,
        };
      }
      case "eye": return this.eyeGoal();
      default: {
        // Auto: the player's view with a slow cinematic drift; moves can take over briefly.
        if (this.director && performance.now() < this.director.until) return this.director;
        this.director = null;
        return { pos: v3(Math.sin(t * 0.2) * 3.2, 6.4 + Math.sin(t * 0.13) * 0.5, 12.2 * sign), look: v3(0, 0.8, 0.2 * sign), fov: 46 };
      }
    }
  }

  /** Which square's piece we are looking through: the selected piece, else the king. */
  eyeSquare() {
    const selected = this.highlightState.selected;
    if (selected && this.pieces.get(selected)?.userData.color === this.me) return selected;
    if (this.eyeSquareOverride && this.pieces.get(this.eyeSquareOverride)) return this.eyeSquareOverride;
    for (const [square, piece] of this.pieces) {
      if (piece.userData.type === "k" && piece.userData.color === this.me) return square;
    }
    return null;
  }

  eyeGoal() {
    const square = this.eyeSquare();
    const piece = square ? this.pieces.get(square) : null;
    const sign = this.me === "w" ? -1 : 1; // facing direction along z
    const position = piece ? piece.position : v3(0, 0, 3.5 * -sign);
    const type = piece ? piece.userData.type : "k";
    const height = PIECE_HEIGHT[type] * 0.92;
    const eye = v3(position.x, position.y + height, position.z + sign * 0.2);
    const theta = (sign > 0 ? 0 : Math.PI) + this.eyeYaw;
    const pitch = -0.2 + this.eyePitch;
    const dir = v3(Math.sin(theta) * Math.cos(pitch), Math.sin(pitch), Math.cos(theta) * Math.cos(pitch));
    return { pos: eye, look: eye.clone().add(dir.multiplyScalar(6)), fov: 78 };
  }

  initOrbitFromCamera(keepCurrent) {
    const target = this.orb.target;
    const offset = this.camState.pos.clone().sub(target);
    const rad = clamp(offset.length(), 5, 32);
    this.orb.rad = keepCurrent ? rad : 14;
    this.orb.pol = clamp(Math.acos(offset.y / (offset.length() || 1)), 0.2, 1.45);
    this.orb.az = Math.atan2(offset.x, offset.z);
    this.orb.spin = false;
  }

  dragCamera(dx, dy) {
    if (this.mode === "eye") {
      this.eyeYaw = clamp(this.eyeYaw - dx * 0.005, -1.3, 1.3);
      this.eyePitch = clamp(this.eyePitch - dy * 0.004, -0.5, 0.6);
      return;
    }
    if (this.mode !== "orbit") this.setCameraMode("orbit");
    this.orb.spin = false;
    this.orb.az -= dx * 0.006;
    this.orb.pol = clamp(this.orb.pol - dy * 0.005, 0.2, 1.45);
  }

  zoomBy(factor) {
    if (this.mode === "eye") return;
    if (this.mode !== "orbit") this.setCameraMode("orbit");
    this.orb.rad = clamp(this.orb.rad * factor, 5, 32);
  }

  updateCamera(dt, now) {
    const state = this.camState;
    let goal;
    if (this.phase === "intro" && this.introCam) {
      goal = this.introCam;
      state.pos.copy(goal.pos);
      state.look.copy(goal.look);
      state.fov = goal.fov;
    } else {
      goal = this.presetGoal(this.mode, now);
      const k = 1 - Math.exp(-dt * (this.mode === "eye" ? 5.5 : this.director ? 3.5 : 2.6));
      state.pos.lerp(goal.pos, k);
      state.look.lerp(goal.look, k);
      state.fov += (goal.fov - state.fov) * k;
    }
    this.camera.position.copy(state.pos);
    if (this.shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake * 0.25;
      this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.25;
      this.shake = Math.max(0, this.shake - dt * 1.4);
    }
    this.camera.lookAt(state.look);
    if (Math.abs(this.camera.fov - state.fov) > 0.01) {
      this.camera.fov = state.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  /** In piece-eye view the source piece and friendly pieces right next to the lens are hidden so they cannot block the view. */
  updateEyeVisibility() {
    const eye = this.mode === "eye" && this.phase === "playing";
    const source = eye ? this.eyeSquare() : null;
    const cam = this.camState.pos;
    this.pieces.forEach((piece, square) => {
      let visible = true;
      if (eye) {
        const dx = piece.position.x - cam.x;
        const dz = piece.position.z - cam.z;
        visible = square !== source && !(piece.userData.color === this.me && Math.hypot(dx, dz) < 1.5);
      }
      piece.visible = visible;
    });
  }

  // ---------------------------------------------------------------- intro

  async runIntro(alive) {
    const sign = this.me === "w" ? 1 : -1;
    this.introCam = { pos: v3(0, 1.8, 26 * sign), look: v3(0, 6, -10 * sign), fov: 68 };
    const list = [...this.pieces.values()];
    list.forEach((piece) => { piece.scale.set(1, 0.001, 1); });
    const waypoints = [
      { pos: v3(0, 1.8, 26 * sign), look: v3(0, 6, -10 * sign), fov: 68 },
      { pos: v3(-9, 2.6, 13 * sign), look: v3(0, 1.4, 0), fov: 52 },
      { pos: v3(0, 6.2, 12.4 * sign), look: v3(0, 0.7, 0.4 * sign), fov: 46 },
    ];
    const lerpCam = (a, b, e) => ({
      pos: a.pos.clone().lerp(b.pos, e),
      look: a.look.clone().lerp(b.look, e),
      fov: lerp(a.fov, b.fov, e),
    });
    const rise = (async () => {
      const order = list.slice().sort((a, b) => Math.abs(b.position.z) - Math.abs(a.position.z) || a.position.x - b.position.x);
      for (let i = 0; i < order.length; i += 1) {
        const piece = order[i];
        this.tw(alive, 0.7, (e) => { piece.scale.y = Math.max(0.001, e); }, easeOutCubic).catch(() => {});
        if (i % 3 === 0) sfx.place();
        await this.tw(alive, 0.07, () => {});
      }
    })();
    const sweep = (async () => {
      await this.tw(alive, 3.2, (e) => { this.introCam = lerpCam(waypoints[0], waypoints[1], e); }, easeInOutCubic);
      await this.tw(alive, 2.6, (e) => { this.introCam = lerpCam(waypoints[1], waypoints[2], e); }, easeInOutCubic);
    })();
    await Promise.all([rise, sweep]);
  }

  finishIntro() {
    this.pieces.forEach((piece) => piece.scale.set(1, 1, 1));
    this.camState.pos.copy(this.introCam?.pos || this.camState.pos);
    this.camState.look.copy(this.introCam?.look || this.camState.look);
    if (this.introCam) this.camState.fov = this.introCam.fov;
    this.introCam = null;
    this.phase = "playing";
    this.cb.onPhase?.("playing");
    if (this.resolveReady) this.resolveReady();
    this.resolveReady = null;
  }

  // ---------------------------------------------------------------- input

  pointerRay(event) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
  }

  pick(event) {
    this.pointerRay(event);
    const pieceHit = this.raycaster.intersectObjects([...this.pieces.values()].filter((p) => p.visible), true)[0];
    const boardHit = this.raycaster.intersectObject(this.pickPlane, false)[0];
    if (pieceHit && (!boardHit || pieceHit.distance < boardHit.distance + 3)) {
      let node = pieceHit.object;
      while (node && !node.userData.isPiece) node = node.parent;
      if (node?.userData.square) return node.userData.square;
    }
    if (boardHit) return squareAt(boardHit.point.x, boardHit.point.z);
    return null;
  }

  handleClick(event) {
    if (this.phase !== "playing" || !this.interactive) return;
    const square = this.pick(event);
    if (square) this.cb.onSquareClick?.(square);
  }

  updateHover(event) {
    if (this.hoverPending || this.phase !== "playing") return;
    this.hoverPending = true;
    requestAnimationFrame(() => {
      this.hoverPending = false;
      if (this.disposed) return;
      const square = this.pick(event);
      this.renderer.domElement.style.cursor = square && this.interactive ? "pointer" : "grab";
    });
  }

  // ---------------------------------------------------------------- frame loop

  loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    const seconds = now / 1000;

    this.runTweens(dt);
    this.updateCamera(dt, now);
    this.updateEyeVisibility();
    this.updateSparks(dt);

    // Selected piece hovers; marks pulse; braziers flicker.
    const selected = this.highlightState.selected;
    this.pieces.forEach((piece, square) => {
      const floating = square === selected && this.phase === "playing" && this.mode !== "eye";
      const target = floating ? 0.22 + Math.sin(seconds * 3) * 0.06 : 0;
      piece.position.y += (target - piece.position.y) * Math.min(1, dt * 10);
    });
    const pulse = 0.75 + Math.sin(seconds * 5) * 0.25;
    this.fxPool.forEach((mark) => {
      if (!mark.used) return;
      if (mark.kind === "move") { mark.ring.scale.setScalar(0.9 + 0.12 * Math.sin(seconds * 4)); mark.dot.position.y = 0.09 + 0.05 * Math.sin(seconds * 4); }
      if (mark.kind === "cap" || mark.kind === "check") mark.ring.scale.setScalar(0.92 + 0.12 * pulse);
      if (mark.kind === "sel") mark.ring.rotation.y = seconds * 1.2;
    });
    this.fireLights.forEach((light) => {
      const flicker = 1 + Math.sin(seconds * 9 + light.userData.phase) * 0.06 + Math.sin(seconds * 23 + light.userData.phase * 2) * 0.04;
      light.userData.flash = Math.max(0, (light.userData.flash || 0) - dt * 3);
      light.intensity = light.userData.base * (flicker + light.userData.flash * 1.8);
    });

    this.renderer.render(this.scene, this.camera);
  };
}

/** Shortest signed angle difference to `delta`, in (-PI, PI]. */
function angleWrap(delta) {
  let d = delta % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
