// Voice moves: turns what the speech recogniser heard into one of the currently legal chess moves.
// The parser is pure (no browser APIs) so it can be unit-tested with `node --test`.

const PIECE_WORDS = {
  pawn: "p", pone: "p", porn: "p", bunt: "p", బంటు: "p", సైనికుడు: "p",
  knight: "n", night: "n", nite: "n", horse: "n", knights: "n", గుర్రం: "n",
  bishop: "b", bishops: "b", ఒంటె: "b",
  rook: "r", rock: "r", brook: "r", rooks: "r", tower: "r", ఏనుగు: "r",
  queen: "q", క్వీన్: "q", రాణి: "q",
  king: "k", కింగ్: "k", రాజు: "k",
};

const NUMBER_WORDS = {
  one: 1, won: 1, ఒకటి: 1, two: 2, too: 2, రెండు: 2, three: 3, free: 3, మూడు: 3, four: 4, for: 4, fore: 4, నాలుగు: 4,
  five: 5, ఐదు: 5, six: 6, sex: 6, ఆరు: 6, seven: 7, ఏడు: 7, eight: 8, ate: 8, ఎనిమిది: 8,
};

const LETTER_WORDS = {
  a: "a", alpha: "a", b: "b", be: "b", bee: "b", bravo: "b", c: "c", see: "c", sea: "c", charlie: "c", d: "d", dee: "d", delta: "d",
  e: "e", ee: "e", echo: "e", f: "f", eff: "f", foxtrot: "f", g: "g", gee: "g", golf: "g", h: "h", aitch: "h", age: "h", hotel: "h",
};

const CAPTURE_WORDS = new Set(["takes", "take", "captures", "capture", "x", "taking", "kills", "kill", "చంపు", "తీసుకో"]);

export function normalizeTranscript(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[.,!?;:'"()]/g, " ")
    .replace(/-/g, " ")
    .replace(/\b([a-h])\s*([1-8])\b/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
}

/** Splits into tokens and finds squares ("e 4", "e four", "e two") in order. */
function scan(tokens) {
  const squares = [];
  const used = new Set();
  const digitAt = (i, afterLetter) => {
    const t = tokens[i];
    if (t === undefined) return null;
    if (/^[1-8]$/.test(t)) return Number(t);
    if (t === "to" && afterLetter) {
      // "e to e four" means e2 -> e4; "e to" at the end of a phrase is just a connector.
      const next = tokens[i + 1];
      return next !== undefined && LETTER_WORDS[next] ? 2 : null;
    }
    if (NUMBER_WORDS[t] !== undefined) return NUMBER_WORDS[t];
    return null;
  };
  for (let i = 0; i < tokens.length; i += 1) {
    const letter = LETTER_WORDS[tokens[i]];
    if (!letter) continue;
    const digit = digitAt(i + 1, true);
    if (digit) {
      squares.push({ square: `${letter}${digit}`, index: i });
      used.add(i); used.add(i + 1);
      i += 1;
    }
  }
  return { squares, used };
}

/**
 * @param {string} transcript what was heard
 * @param {Array} legalMoves chess.js verbose moves for the side to move
 * @returns {{status: "ok"|"ambiguous"|"none", move?: object, candidates: object[], heard: string}}
 */
export function parseVoiceMove(transcript, legalMoves) {
  const heard = normalizeTranscript(transcript);
  const none = { status: "none", candidates: [], heard };
  if (!heard) return none;
  const tokens = heard.split(" ");

  // Castling.
  if (tokens.includes("castle") || tokens.includes("castles") || tokens.includes("castling") || /^o ?o/.test(heard)) {
    const wantsQueenSide = tokens.includes("queenside") || tokens.includes("long") || /o ?o ?o/.test(heard) || (tokens.includes("queen") && tokens.includes("side"));
    const wantsKingSide = tokens.includes("kingside") || tokens.includes("short") || (tokens.includes("king") && tokens.includes("side"));
    const castles = legalMoves.filter((move) => move.flags.includes("k") || move.flags.includes("q"));
    const pool = wantsQueenSide ? castles.filter((m) => m.flags.includes("q")) : wantsKingSide ? castles.filter((m) => m.flags.includes("k")) : castles;
    if (pool.length === 1) return { status: "ok", move: pool[0], candidates: pool, heard };
    if (pool.length > 1) return { status: "ambiguous", candidates: pool, heard };
    return none;
  }

  const { squares, used } = scan(tokens);
  let pieceType = null;
  let wantsCapture = false;
  let promotion = null;
  let fileHint = null;
  let afterSquare = false;
  tokens.forEach((token, i) => {
    if (used.has(i)) { afterSquare = squares.length > 0 && i > squares[0].index; return; }
    if (CAPTURE_WORDS.has(token)) wantsCapture = true;
    const piece = PIECE_WORDS[token];
    if (piece) {
      const isAfterTarget = squares.length > 0 && i > squares[squares.length - 1].index;
      if (isAfterTarget || (afterSquare && squares.length)) promotion = promotion || piece;
      else if (!pieceType) pieceType = piece;
    }
    // "e takes d five": a bare file letter before "takes" selects the pawn's file.
    if (LETTER_WORDS[token] && CAPTURE_WORDS.has(tokens[i + 1] || "")) fileHint = LETTER_WORDS[token];
  });
  if (!squares.length) return none;

  let pool = legalMoves.slice();
  const target = squares[squares.length - 1].square;
  if (squares.length >= 2) pool = pool.filter((m) => m.from === squares[0].square && m.to === target);
  else pool = pool.filter((m) => m.to === target);
  if (pieceType) pool = pool.filter((m) => m.piece === pieceType);
  if (fileHint) pool = pool.filter((m) => m.from[0] === fileHint);
  if (wantsCapture) {
    const captures = pool.filter((m) => m.captured);
    if (captures.length) pool = captures;
  }
  if (!pool.length) return none;
  // Promotion: all four choices share from/to; pick the spoken piece, queen by default.
  if (pool.every((m) => m.promotion)) {
    const wanted = promotion || "q";
    const chosen = pool.filter((m) => m.promotion === wanted);
    pool = chosen.length ? chosen : pool.filter((m) => m.promotion === "q");
  }
  // A bare square ("e4") means the pawn if one can go there and nothing else was named.
  if (pool.length > 1 && !pieceType && squares.length === 1) {
    const pawns = pool.filter((m) => m.piece === "p");
    if (pawns.length === 1) pool = pawns;
  }
  if (pool.length === 1) return { status: "ok", move: pool[0], candidates: pool, heard };
  return { status: "ambiguous", candidates: pool, heard };
}

/** Wraps the browser's SpeechRecognition. Returns null when the browser has none. */
export function createRecognizer({ lang = "en-US", onResult, onState, onError }) {
  const Recognition = typeof window !== "undefined" ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
  if (!Recognition) return null;
  const recognition = new Recognition();
  recognition.lang = lang;
  recognition.interimResults = false;
  recognition.maxAlternatives = 5;
  recognition.continuous = false;
  recognition.onstart = () => onState?.("listening");
  recognition.onend = () => onState?.("idle");
  recognition.onerror = (event) => onError?.(event.error || "error");
  recognition.onresult = (event) => {
    const result = event.results[event.results.length - 1];
    const alternatives = [];
    for (let i = 0; i < result.length; i += 1) alternatives.push(result[i].transcript);
    onResult?.(alternatives);
  };
  return {
    start() { try { recognition.start(); } catch { /* already running */ } },
    stop() { try { recognition.stop(); } catch { /* not running */ } },
    abort() { try { recognition.abort(); } catch { /* not running */ } },
  };
}
