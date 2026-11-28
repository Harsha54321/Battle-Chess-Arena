import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Camera, Eye, FastForward, Flag, LayoutGrid, Maximize2, MessageCircle, Mic, MicOff, Minimize2, MoveHorizontal, Send, Swords, User, Volume2, VolumeX, X } from "lucide-react";
import { ArenaStage } from "../three/arena/ArenaStage";
import { createRecognizer, parseVoiceMove } from "../three/arena/voice";
import ClockChip from "./ClockChip";
import "../styles/arena-screen.css";

const CAMERA_BUTTONS = [
  { id: "eye", label: "Piece-Eye", hint: "See through the selected piece", Icon: Eye },
  { id: "top", label: "Top View", hint: "Strategy map", Icon: LayoutGrid },
  { id: "orbit", label: "Orbit", hint: "Drag to rotate", Icon: MoveHorizontal },
  { id: "auto", label: "Cinematic", hint: "Auto director", Icon: Camera },
  { id: "player", label: "My Seat", hint: "Behind your army", Icon: User },
  { id: "wide", label: "Hall", hint: "The whole room", Icon: Maximize2 },
];

const PIECE_LABEL = { p: "Pawn", n: "Knight", b: "Bishop", r: "Rook", q: "Queen", k: "King" };
const PIECE_GLYPH = { p: "♟", n: "♞", b: "♝", r: "♜", q: "♛", k: "♚" };
const LANGUAGES = [
  { id: "en-US", label: "EN" },
  { id: "te-IN", label: "తెలుగు" },
];
const CONFIRM_MS = 2500;

function useViewportPortrait() {
  const [portrait, setPortrait] = useState(() => window.innerHeight > window.innerWidth * 1.05);
  useEffect(() => {
    const update = () => setPortrait(window.innerHeight > window.innerWidth * 1.05);
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return portrait;
}

/**
 * Full-screen landscape battle arena: the 3D canvas with the game HUD laid over it
 * (clocks, camera buttons, chat, voice, move list). Game.jsx owns all game state.
 */
function ArenaScreen({
  game,
  moves,
  hold = 0,
  playerColor,
  whiteName,
  blackName,
  isAi,
  clock,
  clockAt,
  interactive,
  selected,
  targets,
  soundEnabled,
  playIntro,
  hint,
  chat,
  matchLabel,
  onSquareClick,
  onVoiceMove,
  onResign,
  onExit,
  onToggleSound,
  onFailed,
  stageRef,
}) {
  const containerRef = useRef(null);
  const rootRef = useRef(null);
  const stage = useRef(null);
  const callbacks = useRef({});
  useEffect(() => { callbacks.current = { onSquareClick, onFailed }; });
  const latest = useRef({ moves, targets });
  useEffect(() => { latest.current = { moves, targets }; });
  const movesKey = moves.join(" ");
  const targetsKey = targets.map((target) => `${target.square}${target.capture ? "x" : ""}`).join(",");
  const initial = useRef({ moves, playerColor, isAi, soundEnabled, playIntro });
  const [phase, setPhase] = useState("intro");
  const [cameraMode, setCameraMode] = useState("auto");
  const portrait = useViewportPortrait();
  const [portraitDismissed, setPortraitDismissed] = useState(false);
  const [fullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement));

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    let instance;
    try {
      instance = new ArenaStage(container, {
        onSquareClick: (square) => callbacks.current.onSquareClick?.(square),
        onPhase: setPhase,
        onCameraMode: setCameraMode,
      });
    } catch (error) {
      callbacks.current.onFailed?.(error);
      return undefined;
    }
    stage.current = instance;
    stageRef?.(instance);
    const start = initial.current;
    instance.setPlayerColor(start.playerColor);
    instance.setVsAi(start.isAi);
    instance.setSoundEnabled(start.soundEnabled);
    // A game already under way is laid out straight away instead of replaying every move.
    instance.plannedSan = [...start.moves];
    instance.buildFromMoves(start.moves);
    instance.playIntro();
    if (!start.playIntro) instance.skipIntro();
    return () => {
      stage.current = null;
      stageRef?.(null);
      instance.dispose();
    };
    // The stage is created once per mount; later changes arrive through the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { stage.current?.syncMoves(latest.current.moves, hold); }, [movesKey, hold]);
  useEffect(() => { stage.current?.setClock(clock); }, [clock]);
  useEffect(() => { stage.current?.setInteractive(interactive); }, [interactive]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { stage.current?.setHighlights({ selected, targets: latest.current.targets }); }, [selected, targetsKey]);
  useEffect(() => { stage.current?.setSoundEnabled(soundEnabled); }, [soundEnabled]);
  useEffect(() => { stage.current?.setPlayerColor(playerColor); }, [playerColor]);
  useEffect(() => { stage.current?.setVsAi(isAi); }, [isAi]);

  // Fullscreen + landscape lock (the lock only works inside fullscreen, on phones that support it).
  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        screen.orientation?.unlock?.();
      } else {
        await (rootRef.current || document.documentElement).requestFullscreen();
        await screen.orientation?.lock?.("landscape").catch(() => {});
      }
    } catch {
      // Fullscreen is optional (iOS Safari refuses it); the HUD works either way.
    }
  }, []);

  // ---------------------------------------------------------------- selected piece info
  const selectedInfo = useMemo(() => {
    if (!selected) return null;
    const piece = game.get(selected);
    if (!piece) return null;
    return {
      type: piece.type,
      color: piece.color,
      square: selected,
      moves: targets.filter((target) => !target.capture).length,
      captures: targets.filter((target) => target.capture).length,
    };
  }, [game, selected, targets]);

  // ---------------------------------------------------------------- voice
  const [voice, setVoice] = useState({ state: "idle", heard: "", message: "", move: null });
  const [lang, setLang] = useState("en-US");
  const recognizer = useRef(null);
  const confirmTimer = useRef(0);
  const voiceSupported = useMemo(() => typeof window !== "undefined" && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition), []);
  const myTurn = game.turn() === playerColor && interactive;

  const cancelVoice = useCallback(() => {
    window.clearTimeout(confirmTimer.current);
    recognizer.current?.abort();
    setVoice({ state: "idle", heard: "", message: "", move: null });
  }, []);

  const confirmVoice = useCallback((move) => {
    window.clearTimeout(confirmTimer.current);
    setVoice({ state: "idle", heard: "", message: "", move: null });
    onVoiceMove?.(move);
  }, [onVoiceMove]);

  const handleHeard = useCallback((alternatives) => {
    const legal = game.moves({ verbose: true });
    let best = null;
    for (const text of alternatives) {
      const parsed = parseVoiceMove(text, legal);
      if (parsed.status === "ok") { best = parsed; break; }
      if (!best || (best.status === "none" && parsed.status === "ambiguous")) best = parsed;
    }
    if (best?.status === "ok") {
      setVoice({ state: "confirm", heard: best.heard, message: "", move: best.move });
      window.clearTimeout(confirmTimer.current);
      confirmTimer.current = window.setTimeout(() => confirmVoice(best.move), CONFIRM_MS);
      return;
    }
    if (best?.status === "ambiguous") {
      setVoice({ state: "error", heard: best.heard, message: `Which one? ${best.candidates.slice(0, 4).map((m) => m.san).join(" / ")} — say the starting square too.`, move: null });
      return;
    }
    setVoice({ state: "error", heard: best?.heard || alternatives[0] || "", message: "That is not a legal move here. Try “Knight to f3”.", move: null });
  }, [confirmVoice, game]);

  const startVoice = useCallback(() => {
    if (!voiceSupported) {
      setVoice({ state: "error", heard: "", message: "Voice moves need Chrome, Edge or Safari.", move: null });
      return;
    }
    if (!myTurn) {
      setVoice({ state: "error", heard: "", message: "Wait for your turn, then speak your move.", move: null });
      return;
    }
    if (voice.state === "listening") { recognizer.current?.stop(); return; }
    window.clearTimeout(confirmTimer.current);
    recognizer.current?.abort();
    recognizer.current = createRecognizer({
      lang,
      onState: (state) => setVoice((current) => (state === "listening" ? { state: "listening", heard: "", message: "", move: null } : current.state === "listening" ? { ...current, state: "idle" } : current)),
      onResult: handleHeard,
      onError: (code) => setVoice({ state: "error", heard: "", message: code === "not-allowed" ? "Microphone permission is blocked." : code === "no-speech" ? "I did not hear anything. Tap the mic and try again." : "Voice recognition failed. Try again.", move: null }),
    });
    recognizer.current?.start();
  }, [handleHeard, lang, myTurn, voice.state, voiceSupported]);

  useEffect(() => () => { window.clearTimeout(confirmTimer.current); recognizer.current?.abort(); }, []);
  // A confirmed move that the board no longer allows (turn changed) must not fire.
  useEffect(() => { if (voice.state === "confirm" && !myTurn) cancelVoice(); }, [myTurn, voice.state, cancelVoice]);

  // ---------------------------------------------------------------- chat
  const { enabled: chatEnabled = false, setOpen: setChatOpen, messages: chatMessages = [], text: chatText = "", setText: setChatText, onSend: sendChat, error: chatError = "" } = chat || {};
  useEffect(() => {
    if (!chatEnabled) return undefined;
    setChatOpen?.(true);
    return () => setChatOpen?.(false);
  }, [chatEnabled, setChatOpen]);
  const chatListRef = useRef(null);
  useEffect(() => { if (chatListRef.current) chatListRef.current.scrollTop = chatListRef.current.scrollHeight; }, [chatMessages.length]);

  // ---------------------------------------------------------------- derived HUD text
  const opponentColor = playerColor === "w" ? "b" : "w";
  const myName = playerColor === "w" ? whiteName : blackName;
  const opponentName = playerColor === "w" ? blackName : whiteName;
  const turnText = game.isGameOver() ? "GAME OVER" : game.turn() === playerColor ? "YOUR TURN" : isAi ? "AI THINKING" : "OPPONENT'S TURN";
  const moveNumber = Math.floor(moves.length / 2) + 1;
  const recent = [];
  for (let i = Math.max(0, moves.length - 12); i < moves.length; i += 1) {
    if (i % 2 === 0 || recent.length === 0) recent.push({ n: Math.floor(i / 2) + 1, w: i % 2 === 0 ? moves[i] : "…", b: i % 2 === 0 ? "" : moves[i] });
    else recent[recent.length - 1].b = moves[i];
  }

  return (
    <div className="arena-screen" ref={rootRef} data-phase={phase} data-mode={cameraMode}>
      <div className="arena-canvas-host" ref={containerRef} />

      {phase === "playing" && (
        <>
          <div className="as-top">
            <div className="as-card as-card-me">
              <span className={`as-badge as-badge-${playerColor}`}>♚</span>
              <div><strong>{myName}</strong><small>You · {playerColor === "w" ? "White" : "Black"}</small></div>
              <ClockChip clock={clock} receivedAt={clockAt} color={playerColor} label="You" />
            </div>
            <div className="as-turn">
              <small>MOVE {moveNumber}{matchLabel ? ` · ${matchLabel}` : ""}</small>
              <strong className={game.isCheck() ? "as-turn-check" : ""}>{game.isCheck() && !game.isGameOver() ? "CHECK!" : turnText}</strong>
            </div>
            <div className="as-card as-card-opp">
              <ClockChip clock={clock} receivedAt={clockAt} color={opponentColor} label="Opponent" />
              <div className="as-right"><strong>{opponentName}</strong><small>{isAi ? "Arena AI" : "Opponent"} · {opponentColor === "w" ? "White" : "Black"}</small></div>
              <span className={`as-badge as-badge-${opponentColor}`}>♚</span>
            </div>
          </div>

          <div className="as-tools">
            <Link to="/dashboard" className="as-tool-link" aria-label="Arena lobby" title="Arena lobby"><ArrowLeft size={18} /></Link>
            <button type="button" onClick={onToggleSound} aria-label={soundEnabled ? "Mute" : "Unmute"} title={soundEnabled ? "Mute" : "Unmute"}>{soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}</button>
            <button type="button" onClick={toggleFullscreen} aria-label="Fullscreen" title="Fullscreen">{fullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}</button>
            <button type="button" onClick={onResign} aria-label="Resign" title="Resign"><Flag size={18} /></button>
            <button type="button" onClick={onExit} aria-label="Back to 2D board" title="Back to 2D board"><X size={18} /></button>
          </div>

          {hint && <div className={`as-hint ${hint.urgent ? "as-hint-urgent" : ""}`} role="status">{hint.text}</div>}

          <div className="as-cams" role="toolbar" aria-label="Camera angle">
            {CAMERA_BUTTONS.map(({ id, label, hint: sub, Icon }) => (
              <button key={id} type="button" aria-pressed={cameraMode === id} className={cameraMode === id ? "is-active" : ""} onClick={() => stage.current?.setCameraMode(id)}>
                <Icon size={20} /><span>{label}<small>{sub}</small></span>
              </button>
            ))}
          </div>

          {cameraMode === "eye" && (
            <div className="as-eye-badge"><Eye size={14} /> {selectedInfo ? `Seeing as ${selectedInfo.color === "w" ? "White" : "Black"} ${PIECE_LABEL[selectedInfo.type]}` : "Select a piece to see through its eyes"}</div>
          )}

          <div className="as-chat">
            {chatEnabled ? (
              <>
                <div className="as-chat-list" ref={chatListRef}>
                  {chatMessages.length ? chatMessages.slice(-5).map((item, index) => (
                    <p key={item.id || `${item.message}-${index}`} className={item.own ? "own" : ""}><b>{item.author || item.username}</b> {item.message}</p>
                  )) : <p className="as-muted">No messages yet.</p>}
                </div>
                {chatError && <p className="as-chat-error">{chatError}</p>}
                <form onSubmit={sendChat}>
                  <MessageCircle size={16} />
                  <input value={chatText} onChange={(event) => setChatText?.(event.target.value)} placeholder="Message…" maxLength={500} aria-label="Chat message" />
                  <button type="submit" disabled={!chatText.trim()} aria-label="Send message"><Send size={15} /></button>
                </form>
              </>
            ) : <p className="as-muted">{isAi ? "Chat is for matches against people." : "Chat opens when the match is live."}</p>}
          </div>

          <div className="as-center">
            {(voice.state === "confirm" || voice.state === "error" || voice.state === "listening") && (
              <div className={`as-voice as-voice-${voice.state}`}>
                {voice.state === "listening" && (<><div className="as-wave" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <i key={i} style={{ animationDelay: `${i * 0.08}s` }} />)}</div><strong>Listening… say your move</strong><small>e.g. “Knight to f3” · “e2 to e4” · “castle kingside”</small></>)}
                {voice.state === "confirm" && (
                  <>
                    <div><small>HEARD · {lang === "te-IN" ? "తెలుగు" : "EN"}</small><strong>“{voice.heard}”</strong><small>{PIECE_LABEL[voice.move.piece]} {voice.move.from} → {voice.move.to}{voice.move.captured ? " (capture)" : ""} · plays automatically</small></div>
                    <div className="as-voice-actions"><button type="button" className="ok" onClick={() => confirmVoice(voice.move)}>Confirm</button><button type="button" onClick={cancelVoice} aria-label="Cancel voice move"><X size={16} /></button></div>
                    <i className="as-countdown" style={{ animationDuration: `${CONFIRM_MS}ms` }} />
                  </>
                )}
                {voice.state === "error" && (<><div><small>HEARD{voice.heard ? ` · “${voice.heard}”` : ""}</small><strong>{voice.message}</strong></div><button type="button" onClick={cancelVoice} aria-label="Dismiss"><X size={16} /></button></>)}
              </div>
            )}
            <div className="as-piece">
              {selectedInfo ? (
                <>
                  <strong><span className="glyph">{PIECE_GLYPH[selectedInfo.type]}</span> {PIECE_LABEL[selectedInfo.type].toUpperCase()} <em>{selectedInfo.square}</em></strong>
                  <span><i className="dot green" />{selectedInfo.moves} moves</span>
                  <span><i className="dot red" />{selectedInfo.captures} captures</span>
                  <span><i className="dot gold" />selected</span>
                </>
              ) : <span className="as-muted">{myTurn ? "Tap one of your warriors to see where it can go" : "Watch the battlefield"}</span>}
            </div>
          </div>

          <div className="as-right-col">
            <div className="as-moves">
              <h4>BATTLE LOG</h4>
              {recent.length ? recent.map((row) => <div key={row.n} className="as-mv"><i>{row.n}.</i><span>{row.w}</span><span>{row.b}</span></div>) : <p className="as-muted">No moves yet</p>}
            </div>
            <div className="as-mic-wrap">
              <button type="button" className={`as-mic ${voice.state === "listening" ? "is-live" : ""} ${!voiceSupported ? "is-off" : ""}`} onClick={startVoice} aria-label="Speak a move" title={voiceSupported ? "Speak your move" : "Voice needs Chrome, Edge or Safari"}>
                {voiceSupported ? <Mic size={34} /> : <MicOff size={34} />}
              </button>
              <div className="as-lang" role="group" aria-label="Voice language">
                {LANGUAGES.map((option) => (
                  <button key={option.id} type="button" className={lang === option.id ? "is-active" : ""} onClick={() => setLang(option.id)}>{option.label}</button>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {phase === "intro" && (
        <div className="as-intro">
          <span><Swords size={16} /> The warriors take their positions…</span>
          <button type="button" onClick={() => stage.current?.skipIntro()}><FastForward size={14} /> Skip intro</button>
        </div>
      )}

      {portrait && !portraitDismissed && (
        <div className="as-rotate" role="alert">
          <div className="as-rotate-phone" aria-hidden="true" />
          <strong>Rotate your phone</strong>
          <p>The battle arena plays in landscape.</p>
          <button type="button" onClick={toggleFullscreen}>Go fullscreen</button>
          <button type="button" className="quiet" onClick={() => setPortraitDismissed(true)}>Continue in portrait</button>
        </div>
      )}
    </div>
  );
}

export default ArenaScreen;
