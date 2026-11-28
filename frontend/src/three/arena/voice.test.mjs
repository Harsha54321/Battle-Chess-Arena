// Run with: node --test src/three/arena/voice.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { parseVoiceMove } from "./voice.js";

const mv = (from, to, piece, extra = {}) => ({ from, to, piece, flags: "n", san: `${piece}${to}`, ...extra });
const legal = [
  mv("e2", "e4", "p"), mv("e2", "e3", "p"), mv("d2", "d4", "p"),
  mv("g1", "f3", "n"), mv("g1", "h3", "n"), mv("b1", "c3", "n"), mv("b1", "a3", "n"),
  mv("f3", "e5", "n", { captured: "p", flags: "c" }), mv("d2", "e5", "p", { captured: "p", flags: "c" }),
  mv("e1", "g1", "k", { flags: "k" }), mv("e1", "c1", "k", { flags: "q" }),
];

test("piece and square", () => {
  const r = parseVoiceMove("Knight to f3", legal);
  assert.equal(r.status, "ok");
  assert.equal(r.move.from, "g1");
});
test("bare square means the pawn", () => {
  assert.equal(parseVoiceMove("e four", legal).move.from, "e2");
  assert.equal(parseVoiceMove("e4", legal).move.to, "e4");
});
test("two squares", () => {
  assert.equal(parseVoiceMove("e2 to e4", legal).move.to, "e4");
  assert.equal(parseVoiceMove("e two e four", legal).move.to, "e4");
  assert.equal(parseVoiceMove("g1 to f3", legal).move.piece, "n");
});
test("captures prefer capture moves and piece names disambiguate", () => {
  assert.equal(parseVoiceMove("knight takes e5", legal).move.from, "f3");
  assert.equal(parseVoiceMove("pawn takes e five", legal).move.from, "d2");
  assert.equal(parseVoiceMove("d takes e five", legal).move.from, "d2");
});
test("castling", () => {
  assert.equal(parseVoiceMove("castle kingside", legal).move.flags, "k");
  assert.equal(parseVoiceMove("castle queenside", legal).move.flags, "q");
  assert.equal(parseVoiceMove("castle", legal).status, "ambiguous");
});
test("Telugu words", () => {
  assert.equal(parseVoiceMove("గుర్రం f మూడు", legal).move.from, "g1");
});
test("illegal or unclear speech", () => {
  assert.equal(parseVoiceMove("hello there", legal).status, "none");
  assert.equal(parseVoiceMove("knight to e4", legal).status, "none");
});
test("promotion picks spoken piece, queen by default", () => {
  const promo = ["q", "r", "b", "n"].map((p) => mv("a7", "a8", "p", { promotion: p }));
  assert.equal(parseVoiceMove("a seven a eight", promo).move.promotion, "q");
  assert.equal(parseVoiceMove("a8 promote rook", promo).move.promotion, "r");
});
