import { useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import { AlertTriangle, ArrowLeft, BookOpen, Box, Crown, Flag, Handshake, LoaderCircle, Maximize2, MessageCircle, RotateCcw, Send, Square, Swords, Trophy, Volume2, X } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { cancelMatchmaking, claimMatchDraw, connectToMatch, createMatch, flagMatchClock, getMatch, getMatchMessages, pressMatchClock, recordMove, requestThreeDAccess, sendMatchMessage, surrenderMatch } from "../services/api";
import ArenaScreen from "../components/ArenaScreen";
import AvatarBadge from "../components/AvatarBadge";
import ClockChip from "../components/ClockChip";
import { flaggedColor } from "../three/clockMath";
import { playMoveSound } from "../services/gameAudio";
import { getGameSettings, saveGameSettings, subscribeToGameSettings } from "../services/gameSettings";
import "../styles/game.css";
import "../styles/game-fixed.css";
import "../styles/game-chat.css";
import "../styles/game-overlays.css";

const themes = [
  { id: "nebula", label: "Nebula", color: "#61dafb" },
  { id: "ember", label: "Ember", color: "#ff9b5b" },
  { id: "jade", label: "Jade", color: "#6be5a1" },
];

const pieceGlyphs = {
  w: { p: "♙", n: "♘", b: "♗", r: "♖", q: "♕", k: "♔" },
  b: { p: "♟", n: "♞", b: "♝", r: "♜", q: "♛", k: "♚" },
};

const TIME_CONTROLS = [180, 300, 600, 900];
const DEFAULT_TIME_CONTROL = 600;

function parseTimeControl(value) {
  if (value === null) return DEFAULT_TIME_CONTROL;
  const seconds = Number(value);
  return seconds === 0 || TIME_CONTROLS.includes(seconds) ? seconds : DEFAULT_TIME_CONTROL;
}

function supportsWebGL() {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(window.WebGLRenderingContext && (canvas.getContext("webgl2") || canvas.getContext("webgl")));
  } catch {
    return false;
  }
}

function formatMove(move, index) {
  return `${Math.floor(index / 2) + 1}${index % 2 === 0 ? "." : "..."} ${move}`;
}

function getStoredPlayer() {
  try {
    return JSON.parse(localStorage.getItem("battleChessUser") || "null");
  } catch {
    return null;
  }
}

function getTerminationLabel(termination) {
  return {
    checkmate: "Checkmate",
    stalemate: "Stalemate",
    insufficient_material: "Insufficient material",
    seventyfive_moves: "75-move rule",
    fivefold_repetition: "Fivefold repetition",
    resignation: "Resignation",
    threefold_repetition: "Threefold repetition claimed",
    fifty_moves: "50-move rule claimed",
  }[termination] || "Game over";
}

function Game() {
  const [searchParams] = useSearchParams();
  const requestedMatchId = searchParams.get("match");
  const requestedMode = searchParams.get("mode") === "ai" ? "ai" : "quick_match";
  const requestedDifficulty = ["beginner", "intermediate", "advanced"].includes(searchParams.get("difficulty"))
    ? searchParams.get("difficulty")
    : "beginner";
  const requestedTime = parseTimeControl(searchParams.get("time"));
  const [game, setGame] = useState(() => new Chess());
  const [selected, setSelected] = useState(null);
  const [theme, setTheme] = useState("nebula");
  const [settings, setSettings] = useState(getGameSettings);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessage, setChatMessage] = useState("");
  const [chatMessages, setChatMessages] = useState([]);
  const [chatError, setChatError] = useState("");
  const [matchId, setMatchId] = useState(null);
  const [matchStatus, setMatchStatus] = useState(() => getStoredPlayer()?.id ? "starting" : "local");
  const [matchInfo, setMatchInfo] = useState(null);
  const [playerColor, setPlayerColor] = useState("w");
  const [pendingPromotion, setPendingPromotion] = useState(null);
  const [claimingDraw, setClaimingDraw] = useState(false);
  const [localTermination, setLocalTermination] = useState("");
  const [localResult, setLocalResult] = useState("");
  const [syncError, setSyncError] = useState("");
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [isSubmittingMove, setIsSubmittingMove] = useState(false);
  const [savedMoveCount, setSavedMoveCount] = useState(0);
  const [clockAt, setClockAt] = useState(() => performance.now());
  const [view, setView] = useState("2d");
  const [threeD, setThreeD] = useState({ state: "idle", info: null });
  const [finalDelayDone, setFinalDelayDone] = useState(false);
  const hasCreatedMatch = useRef(false);
  const threeDRequested = useRef(false);
  const pressInFlight = useRef(false);
  const flagAttempt = useRef({ key: "", at: 0 });
  const stageHandle = useRef(null);
  const [notice, setNotice] = useState("");
  const noticeTimer = useRef(0);
  const moveInFlight = useRef(false);
  const board = game.board();
  const checkedKingRow = game.isCheck()
    ? board.findIndex((row) => row.some((piece) => piece?.type === "k" && piece.color === game.turn()))
    : -1;
  const checkedKingColumn = checkedKingRow >= 0
    ? board[checkedKingRow].findIndex((piece) => piece?.type === "k" && piece.color === game.turn())
    : -1;
  const checkedKingSquare = checkedKingColumn >= 0
    ? `${String.fromCharCode(97 + checkedKingColumn)}${8 - checkedKingRow}`
    : null;
  const displayedBoard = playerColor === "b"
    ? board.slice().reverse().map((row) => row.slice().reverse())
    : board;
  const history = matchId
    ? matchInfo?.moves?.map((move) => move.notation) || []
    : game.history();
  const legalTargets = selected ? game.moves({ square: selected, verbose: true }).map((move) => move.to) : [];
  const currentPlayer = getStoredPlayer();
  const yourPlayer = matchInfo
    ? playerColor === "w" ? matchInfo.white_player : matchInfo.black_player
    : currentPlayer;
  const isAiGame = matchInfo?.mode === "ai" || requestedMode === "ai";
  const aiDifficultyLabel = ({
    beginner: "Beginner",
    intermediate: "Intermediate",
    advanced: "Advanced",
  })[matchInfo?.ai_difficulty || requestedDifficulty];
  const opponent = matchInfo?.mode === "ai"
    ? { username: "Arena AI" }
    : matchInfo
      ? playerColor === "w" ? matchInfo.black_player : matchInfo.white_player
      : null;
  const isSearching = matchStatus === "waiting";
  const hasFinalResult = Boolean(matchInfo?.result || localResult);
  const isLocalGameOver = matchStatus === "local" && (game.isGameOver() || Boolean(localTermination));
  const showFinalDialog = matchStatus === "completed"
    || (matchStatus === "abandoned" && hasFinalResult)
    || isLocalGameOver;
  const finalResult = matchInfo?.result || localResult || (
    game.isCheckmate()
      ? game.turn() === "w" ? "black_wins" : "white_wins"
      : game.isDraw() ? "draw" : ""
  );
  const finalTermination = matchInfo?.termination || localTermination || (
    game.isCheckmate() ? "checkmate"
      : game.isStalemate() ? "stalemate"
        : game.isInsufficientMaterial() ? "insufficient_material"
          : game.isThreefoldRepetition() ? "threefold_repetition"
            : game.isDrawByFiftyMoves() ? "fifty_moves" : ""
  );
  const drawClaimAvailable = matchStatus === "synced"
    ? Boolean(matchInfo?.can_claim_draw)
    : matchStatus === "local" && (game.isThreefoldRepetition() || game.isDrawByFiftyMoves());
  const winnerColor = finalResult === "white_wins" ? "w" : finalResult === "black_wins" ? "b" : null;
  const outcomeText = finalResult === "draw"
    ? "Draw"
    : winnerColor === playerColor ? "You won" : winnerColor ? "You lost" : "Game ended";

  const clock = matchInfo?.clock || null;
  const awaitingPress = clock?.awaiting_press || "";
  const is3D = view === "3d";
  // Until the server says whether this game is 3D, show a placeholder instead of flashing the 2D board.
  const webglOk = useMemo(() => supportsWebGL(), []);
  const threeDPending = webglOk && threeD.state === "idle" && ["starting", "waiting", "synced"].includes(matchStatus);
  const whiteName = matchInfo?.white_player?.username || "White";
  const blackName = matchInfo?.black_player?.username || (isAiGame ? "Arena AI" : "Black");
  // Against the AI the reply is already known; keep it off the table until the player has pressed their clock.
  // The arena has no physical clock button: the clock is pressed for the player, so nothing is held back.
  const heldMoves = 0;
  const canMove3D = matchStatus === "synced"
    && !game.isGameOver()
    && !showFinalDialog
    && !isSubmittingMove
    && !pendingPromotion
    && !awaitingPress
    && game.turn() === playerColor;
  const targets3D = selected
    ? game.moves({ square: selected, verbose: true }).map((move) => ({ square: move.to, capture: move.flags.includes("c") || move.flags.includes("e") }))
    : [];
  const finalDialogVisible = showFinalDialog && (view !== "3d" || finalDelayDone);
  const threeDInfo = threeD.info;
  const hint3D = notice ? { text: notice, urgent: true }
    : matchStatus !== "synced" || showFinalDialog ? null
    : game.turn() === playerColor ? null
      : { text: isAiGame ? "The AI is thinking…" : "Opponent's move" };

  function flashNotice(text) {
    window.clearTimeout(noticeTimer.current);
    setNotice(text);
    noticeTimer.current = window.setTimeout(() => setNotice(""), 2800);
  }

  // Either button counts as "my" press: the player's own hand always goes to their own button.
  async function handlePressClock() {
    const player = getStoredPlayer();
    if (!matchId || !player?.id || matchStatus !== "synced") return;
    if (awaitingPress !== playerColor) {
      if (awaitingPress) flashNotice("Your opponent still has to press their clock.");
      else if (clock) flashNotice("Make your move first, then press your clock.");
      return;
    }
    if (pressInFlight.current) return;
    pressInFlight.current = true;
    try {
      // The animation normally finishes in about a second; never let it block the real press.
      await Promise.race([
        stageHandle.current?.pressClock(playerColor),
        new Promise((resolve) => { window.setTimeout(resolve, 2500); }),
      ]);
      const match = await pressMatchClock(matchId);
      applyMatchState(match, player.id);
      setSyncError("");
    } catch (error) {
      const message = error.response?.data?.error || "The clock could not be pressed. Please try again.";
      setSyncError(message);
      flashNotice(message);
    } finally {
      pressInFlight.current = false;
    }
  }

  async function settleFlag() {
    const player = getStoredPlayer();
    if (!matchId || !player?.id) return;
    const key = `${matchId}:${clockAt}`;
    const now = performance.now();
    if (flagAttempt.current.key === key && now - flagAttempt.current.at < 1500) return;
    flagAttempt.current = { key, at: now };
    try {
      const match = await flagMatchClock(matchId);
      applyMatchState(match, player.id);
    } catch {
      // The next clock tick asks again.
    }
  }

  function appendChatMessages(incomingMessages) {
    const playerId = getStoredPlayer()?.id;
    setChatMessages((currentMessages) => {
      const messagesById = new Map(currentMessages.map((message) => [message.id, message]));
      incomingMessages.forEach((message) => {
        messagesById.set(message.id, {
          ...message,
          author: message.username,
          own: message.player_id === playerId,
        });
      });
      return [...messagesById.values()].sort((left, right) => (
        new Date(left.created_at) - new Date(right.created_at) || left.id - right.id
      ));
    });
  }

  useEffect(() => {
    if (hasCreatedMatch.current) return;
    hasCreatedMatch.current = true;

    const player = getStoredPlayer();

    if (!player?.id) {
      return;
    }

    const matchRequest = requestedMatchId
      ? getMatch(requestedMatchId)
      : createMatch(player.id, requestedMode, requestedDifficulty, requestedTime);
    matchRequest
      .then((match) => {
        applyMatchState(match, player.id);
        setMatchId(match.id);
        setSavedMoveCount(match.moves?.length || 0);
        if (match.fen && match.fen !== "startpos") setGame(new Chess(match.fen));
      })
      .catch((error) => {
        setMatchStatus("error");
        setSyncError(error.response?.data?.error || (
          requestedMatchId ? "This match is no longer available." : "Unable to create a match. Please try again."
        ));
      });
  }, [requestedMatchId, requestedMode, requestedDifficulty, requestedTime]);

  useEffect(() => subscribeToGameSettings(setSettings), []);

  // Free players get their first two games in 3D, premium players always. The server keeps the count.
  useEffect(() => {
    if (!matchId || matchStatus !== "synced" || threeDRequested.current) return;
    const player = getStoredPlayer();
    if (!player?.id) return;
    threeDRequested.current = true;
    if (!supportsWebGL()) {
      setThreeD({ state: "unsupported", info: null });
      return;
    }
    requestThreeDAccess(player.id, matchId)
      .then((response) => {
        setThreeD({ state: response.allowed ? "allowed" : "denied", info: response.three_d });
        if (response.allowed) setView("3d");
      })
      .catch(() => setThreeD({ state: "error", info: null }));
  }, [matchId, matchStatus]);

  // Neither the 2D board nor the 3D arena has a physical button, so the clock is pressed for the player.
  useEffect(() => {
    if (threeDPending || !matchId || matchStatus !== "synced") return;
    if (!clock || clock.awaiting_press !== playerColor || pressInFlight.current) return;
    const player = getStoredPlayer();
    if (!player?.id) return;
    pressInFlight.current = true;
    pressMatchClock(matchId)
      .then((match) => applyMatchState(match, player.id))
      .catch((error) => setSyncError(error.response?.data?.error || "The clock could not be pressed."))
      .finally(() => { pressInFlight.current = false; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, threeDPending, matchId, matchStatus, clock, playerColor]);

  // Ask the server to settle the game when a running clock reaches zero.
  useEffect(() => {
    if (!matchId || matchStatus !== "synced" || !clock?.running) return undefined;
    const intervalId = window.setInterval(() => {
      if (flaggedColor(clock, clockAt, performance.now())) settleFlag();
    }, 500);
    return () => window.clearInterval(intervalId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId, matchStatus, clock, clockAt]);

  // Let the last piece finish moving on the 3D table before the result card covers it.
  useEffect(() => {
    if (!showFinalDialog || view !== "3d") {
      setFinalDelayDone(false);
      return undefined;
    }
    // Checkmate lets the last move play out on the table; resignations and flags need much less time.
    const timeoutId = window.setTimeout(() => setFinalDelayDone(true), finalTermination === "checkmate" ? 3500 : 900);
    return () => window.clearTimeout(timeoutId);
  }, [showFinalDialog, view, finalTermination]);

  function applyMatchState(match, playerId) {
    setClockAt(performance.now());
    setMatchInfo(match);
    setPlayerColor(match.black_player?.id === playerId ? "b" : "w");
    setMatchStatus(match.status === "waiting" ? "waiting" : match.status === "active" ? "synced" : match.status);
  }

  useEffect(() => {
    if (!matchId || !["waiting", "synced"].includes(matchStatus) || (matchStatus === "synced" && realtimeConnected)) return undefined;
    const pollMatch = async () => {
      try {
        const match = await getMatch(matchId);
        if (moveInFlight.current) return;
        const player = getStoredPlayer();
        if (player?.id) applyMatchState(match, player.id);
        setSavedMoveCount(match.moves?.length || 0);
        if (match.fen && match.fen !== "startpos") {
          setGame((currentGame) => currentGame.fen() === match.fen ? currentGame : new Chess(match.fen));
        }
      } catch {
        setSyncError("Live match sync is temporarily unavailable. Reconnecting...");
      }
    };
    const intervalId = window.setInterval(pollMatch, 2000);
    return () => window.clearInterval(intervalId);
  }, [matchId, matchStatus, realtimeConnected]);

  useEffect(() => {
    if (!matchId || !chatOpen) return undefined;
    let isCurrent = true;
    getMatchMessages(matchId)
      .then((messages) => {
        if (!isCurrent) return;
        appendChatMessages(messages);
        setChatError("");
      })
      .catch((error) => {
        if (isCurrent) setChatError(error.response?.data?.error || "Unable to load match chat.");
      });
    return () => {
      isCurrent = false;
    };
  }, [matchId, chatOpen]);

  useEffect(() => {
    if (!matchId || !chatOpen) return undefined;
    const intervalId = window.setInterval(async () => {
      try {
        appendChatMessages(await getMatchMessages(matchId));
      } catch (error) {
        setChatError(error.response?.data?.error || "Match chat sync is unavailable.");
      }
    }, 3000);
    return () => window.clearInterval(intervalId);
  }, [matchId, chatOpen]);

  useEffect(() => {
    if (!matchId || matchStatus !== "synced" || matchInfo?.mode === "ai") return undefined;
    const socket = connectToMatch(
      matchId,
      (event) => {
        if (event.type === "chat_message") {
          appendChatMessages([event.message]);
          return;
        }
        if (event.type !== "match_snapshot" && event.type !== "match_update") return;
        const player = getStoredPlayer();
        if (player?.id) applyMatchState(event.match, player.id);
        setSavedMoveCount(event.match.moves?.length || 0);
        setGame((currentGame) => currentGame.fen() === event.match.fen
          ? currentGame
          : new Chess(event.match.fen));
        setSyncError("");
      },
      setRealtimeConnected,
    );
    return () => {
      socket?.close();
      setRealtimeConnected(false);
    };
  }, [matchId, matchStatus, matchInfo?.mode]);

  async function handleCancelSearch() {
    try {
      const response = await cancelMatchmaking(matchId);
      if (response.status === "already_matched") {
        const player = getStoredPlayer();
        if (player?.id) {
          applyMatchState(response.match, player.id);
          setGame(new Chess(response.match.fen));
        }
        return;
      }
      setMatchStatus("abandoned");
      setMatchId(null);
      setMatchInfo(null);
      setSyncError("");
    } catch (error) {
      setSyncError(error.response?.data?.error || "Unable to cancel matchmaking. Please try again.");
    }
  }

  async function commitMove(from, to, promotion) {
    const nextGame = new Chess(game.fen());
    let move;
    try {
      move = nextGame.move({ from, to, promotion });
    } catch {
      setSelected(null);
      setPendingPromotion(null);
      return;
    }
    setSelected(null);
    setPendingPromotion(null);

    const player = getStoredPlayer();
    if (matchId && player?.id) {
      moveInFlight.current = true;
      setIsSubmittingMove(true);
      setGame(nextGame);
      setMatchInfo((currentMatch) => currentMatch ? {
        ...currentMatch,
        moves: [...(currentMatch.moves || []), {
          move_number: savedMoveCount + 1,
          notation: move.san,
          from: move.from,
          to: move.to,
        }],
      } : currentMatch);
      try {
        const response = await recordMove(matchId, {
          move_number: savedMoveCount + 1,
          from: move.from,
          to: move.to,
          ...(move.promotion ? { promotion: move.promotion } : {}),
        });
        applyMatchState(response.match, player.id);
        setGame(new Chess(response.match.fen));
        setSavedMoveCount(response.match.moves.length);
        setSyncError("");
        playConfiguredMoveSound();
      } catch (error) {
        setSyncError(error.response?.data?.error || "Move could not be accepted by the server.");
        try {
          const latestMatch = await getMatch(matchId);
          applyMatchState(latestMatch, player.id);
          setGame(new Chess(latestMatch.fen));
          setSavedMoveCount(latestMatch.moves.length);
        } catch {
          setGame(game);
          setMatchInfo(matchInfo);
          setSyncError("Move could not be accepted, and the server state could not be refreshed.");
        }
      } finally {
        moveInFlight.current = false;
        setIsSubmittingMove(false);
      }
      return;
    }

    setGame(nextGame);
    playConfiguredMoveSound();
  }

  function playConfiguredMoveSound() {
    if (!settings.soundEffectsEnabled) return;
    playMoveSound().catch((error) => {
      setSyncError(error.message || "Game sound effects are unavailable.");
    });
  }

  async function handleSquareClick(square) {
    const piece = game.get(square);
    if ((matchStatus !== "local" && matchStatus !== "synced") || game.isGameOver() || pendingPromotion) return;
    if (moveInFlight.current) return;
    if (game.turn() !== playerColor) return;
    if (selected && legalTargets.includes(square)) {
      const matchingMoves = game.moves({ square: selected, verbose: true })
        .filter((move) => move.to === square);
      if (matchingMoves.some((move) => move.promotion)) {
        setPendingPromotion({ from: selected, to: square });
        setSelected(null);
      } else {
        await commitMove(selected, square, undefined);
      }
      return;
    }
    setSelected(piece && piece.color === game.turn() ? square : null);
  }

  function resetGame() {
    setGame(new Chess());
    setSelected(null);
    setPendingPromotion(null);
    setLocalTermination("");
    setLocalResult("");
  }

  async function handleClaimDraw() {
    if (!matchId || !drawClaimAvailable || claimingDraw) {
      if (!matchId && drawClaimAvailable) {
        setLocalTermination(game.isThreefoldRepetition() ? "threefold_repetition" : "fifty_moves");
        setLocalResult("draw");
      }
      return;
    }
    setClaimingDraw(true);
    try {
      const match = await claimMatchDraw(matchId);
      const player = getStoredPlayer();
      if (player?.id) applyMatchState(match, player.id);
      setGame(new Chess(match.fen));
      setSyncError("");
    } catch (error) {
      setSyncError(error.response?.data?.error || "The draw claim could not be accepted.");
    } finally {
      setClaimingDraw(false);
    }
  }

  async function sendChatMessage(event) {
    event.preventDefault();
    const message = chatMessage.trim();
    if (!message || !matchId || matchStatus !== "synced") return;
    setChatError("");
    try {
      const sent = await sendMatchMessage(matchId, message);
      appendChatMessages([sent]);
      setChatMessage("");
    } catch (error) {
      setChatError(error.response?.data?.error || "Message could not be sent. Please try again.");
    }
  }

  // Voice moves arrive as a verified legal move; they go through the same path as a tap.
  async function playVoiceMove(move) {
    if ((matchStatus !== "local" && matchStatus !== "synced") || game.isGameOver() || pendingPromotion || moveInFlight.current) return;
    if (game.turn() !== playerColor) return;
    await commitMove(move.from, move.to, move.promotion);
  }

  async function handleSurrender() {
    if (settings.confirmBeforeResigning && !window.confirm("Resign this game? This will count as a loss.")) return;
    const player = getStoredPlayer();
    if (!matchId || !player?.id) {
      setLocalTermination("resignation");
      setLocalResult(playerColor === "w" ? "black_wins" : "white_wins");
      return;
    }
    try {
      const match = await surrenderMatch(matchId, player.id);
      applyMatchState(match, player.id);
    } catch (error) {
      setSyncError(error.response?.data?.error || "Unable to surrender this match. Please try again.");
    }
  }

  return (
    <main className={`game-station theme-${theme} ${isSearching ? "is-searching" : ""} ${is3D ? "is-3d" : ""}`}>
      <div className="game-atmosphere" aria-hidden="true"><span className="atmosphere-orb orb-one" /><span className="atmosphere-orb orb-two" /><span className="star-field" /></div>
      <header className="game-header">
        <Link to="/dashboard" className="back-link"><ArrowLeft size={17} /> Arena lobby</Link>
        <div className="match-title"><span className={`live-dot ${matchStatus === "synced" ? "live-dot-active" : ""}`} /> {isAiGame ? "AI match" : matchStatus === "local" ? "Local game" : "Quick match"}</div>
        <div className="header-actions">
          <button className="icon-button" type="button" onClick={() => {
            try {
              setSettings(saveGameSettings({ soundEffectsEnabled: !settings.soundEffectsEnabled }));
              setSyncError("");
            } catch {
              setSyncError("Game sound settings could not be saved.");
            }
          }} aria-label={settings.soundEffectsEnabled ? "Mute game" : "Unmute game"} title={settings.soundEffectsEnabled ? "Mute" : "Unmute"}><Volume2 size={18} /></button>
          {threeD.state === "allowed" && <button className="icon-button" type="button" onClick={() => setView(is3D ? "2d" : "3d")} aria-label={is3D ? "Switch to 2D board" : "Switch to 3D arena"} title={is3D ? "Switch to 2D board" : "Switch to 3D arena"}>{is3D ? <Square size={18} /> : <Box size={18} />}</button>}
          {!isAiGame && <button className="icon-button" type="button" onClick={() => setChatOpen(true)} aria-label="Open chat" aria-expanded={chatOpen} title="Chat" disabled={!matchId || isSearching}><MessageCircle size={18} /></button>}
          <button className="icon-button" type="button" aria-label="Fullscreen" title="Fullscreen"><Maximize2 size={18} /></button>
        </div>
      </header>

      {chatOpen && !is3D && <div className="chat-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setChatOpen(false); }}>
        <section className="chat-modal" role="dialog" aria-modal="true" aria-labelledby="chat-modal-title">
          <div className="chat-modal-heading"><div><p className="panel-kicker">MATCH COMMUNICATION</p><h2 id="chat-modal-title">Live chat <span>● online</span></h2></div><button className="chat-close" type="button" onClick={() => setChatOpen(false)} aria-label="Close chat"><X size={18} /></button></div>
          <div className="chat-modal-messages">{chatMessages.length ? chatMessages.map((item, index) => <div className={`chat-message ${item.own ? "chat-message-own" : ""}`} key={item.id || `modal-${item.message}-${index}`}><span>{item.author || item.username}</span><p>{item.message}</p></div>) : <p className="chat-empty-state">No messages yet. Say hello to your opponent.</p>}</div>
          {chatError && <p className="chat-error" role="alert">{chatError}</p>}
          <form className="chat-form" onSubmit={sendChatMessage}><input autoFocus value={chatMessage} onChange={(event) => setChatMessage(event.target.value)} placeholder={matchStatus === "synced" ? "Send a message..." : "Match chat is read-only"} aria-label="Chat message" maxLength={500} disabled={matchStatus !== "synced"} /><button type="submit" aria-label="Send message" disabled={!chatMessage.trim() || matchStatus !== "synced"}><Send size={15} /></button></form>
        </section>
      </div>}

      <section className="game-layout">
        <aside className="player-rail player-rail-top">
          <div className="player-card">
            <AvatarBadge className="player-avatar-badge" avatar={isAiGame ? "ai" : opponent?.avatar} name={opponent?.username || "?"} size={48} />
            <div><strong>{opponent?.username || (isSearching ? "Searching..." : "Opponent")}</strong><span>{opponent ? isAiGame ? `${aiDifficultyLabel} · Black` : `${playerColor === "w" ? "Black" : "White"} · ${opponent.rating} ELO` : "Waiting to be paired"}</span></div>
            <ClockChip clock={clock} receivedAt={clockAt} color={playerColor === "w" ? "b" : "w"} label="Opponent" />
          </div>
        </aside>
        <section className={`board-zone ${is3D ? "board-zone-3d" : ""}`} aria-label="Chess board">
          {is3D && <ArenaScreen
            game={game}
            moves={history}
            hold={heldMoves}
            playerColor={playerColor}
            whiteName={whiteName}
            blackName={blackName}
            isAi={isAiGame}
            clock={clock}
            clockAt={clockAt}
            interactive={canMove3D}
            selected={selected}
            targets={targets3D}
            soundEnabled={settings.soundEffectsEnabled}
            playIntro={history.length === 0}
            hint={hint3D}
            matchLabel={isAiGame ? "AI MATCH" : "LIVE MATCH"}
            chat={{
              enabled: !isAiGame && matchStatus === "synced",
              setOpen: setChatOpen,
              messages: chatMessages,
              text: chatMessage,
              setText: setChatMessage,
              onSend: sendChatMessage,
              error: chatError,
            }}
            onSquareClick={handleSquareClick}
            onVoiceMove={playVoiceMove}
            onResign={handleSurrender}
            onExit={() => setView("2d")}
            onToggleSound={() => {
              try { setSettings(saveGameSettings({ soundEffectsEnabled: !settings.soundEffectsEnabled })); } catch { setSyncError("Game sound settings could not be saved."); }
            }}
            onFailed={() => { setView("2d"); setSyncError("3D could not start on this device, so the 2D board is shown."); }}
            stageRef={(instance) => { stageHandle.current = instance; }}
          />}
          {threeDPending && <div className="arena3d-loading" role="status"><span className="arena3d-loading-ring" />Preparing the arena…</div>}
          {!is3D && !threeDPending && <div className="board-frame"><div className="chess-board">
            {displayedBoard.map((row, rowIndex) => row.map((piece, columnIndex) => {
              const rank = playerColor === "b" ? rowIndex + 1 : 8 - rowIndex;
              const fileIndex = playerColor === "b" ? 7 - columnIndex : columnIndex;
              const square = `${String.fromCharCode(97 + fileIndex)}${rank}`;
              const isDark = (fileIndex + 8 - rank) % 2 === 1;
              const isSelected = square === selected;
              const isTarget = legalTargets.includes(square);
              const inputDisabled = (matchStatus !== "local" && matchStatus !== "synced")
                || game.isGameOver()
                || showFinalDialog
                || isSubmittingMove
                || (matchStatus === "synced" && game.turn() !== playerColor)
                || Boolean(pendingPromotion);
              return <button className={`board-square ${isDark ? "square-dark" : "square-light"} ${isSelected ? "is-selected" : ""} ${isTarget ? "is-target" : ""} ${square === checkedKingSquare ? "is-in-check" : ""}`} key={square} type="button" onClick={() => handleSquareClick(square)} disabled={inputDisabled} aria-label={`${square}${piece ? ` ${piece.color === "w" ? "white" : "black"} ${piece.type}` : " empty"}${square === checkedKingSquare ? ", king in check" : ""}`}>
                {piece && <span className={`chess-piece piece-${piece.color}`}>{pieceGlyphs[piece.color][piece.type]}</span>}
                {settings.showCoordinates && columnIndex === 0 && <span className="rank-label">{rank}</span>}{settings.showCoordinates && rowIndex === 7 && <span className="file-label">{String.fromCharCode(97 + fileIndex)}</span>}
              </button>;
            }))}
          </div></div>}
          <div className="board-caption">
            <span><Swords size={14} /> {isAiGame ? "AI BOARD" : matchStatus === "local" ? "LOCAL BOARD" : "LIVE BOARD"}</span>
            <em className={game.isCheck() ? "board-check-warning" : ""}>{game.isCheck() ? `CHECK! ${game.turn() === playerColor ? "Your" : "Opponent's"} king is under attack` : isSubmittingMove ? isAiGame ? "AI is thinking..." : "Saving move..." : matchStatus === "waiting" ? "Searching for an opponent" : matchStatus === "synced" ? `${game.turn() === playerColor ? "Your move" : isAiGame ? "AI to move" : "Opponent's move"} · ${realtimeConnected ? "live" : "syncing"}` : matchStatus === "starting" ? "Connecting to arena..." : showFinalDialog ? "Game over" : "Choose a piece"}</em>
          </div>
        </section>
        <aside className="game-sidebar">
          {syncError && <div className="station-panel sync-error" role="status">{syncError}</div>}
          {matchStatus === "abandoned" && !hasFinalResult && <div className="station-panel turn-panel"><div className="panel-kicker">SEARCH ENDED</div><div className="turn-value">Your queue has closed</div><div className="turn-meta">Start another match from the arena lobby.</div><Link to="/dashboard" className="surrender-button">Return to lobby</Link></div>}
          {matchStatus === "error" && <div className="station-panel turn-panel"><div className="panel-kicker">MATCH UNAVAILABLE</div><div className="turn-meta">Return to the lobby and try again.</div><Link to="/dashboard" className="surrender-button">Return to lobby</Link></div>}
          {!showFinalDialog && <div className={`station-panel turn-panel ${game.isCheck() ? "is-in-check" : ""}`}><div className="panel-kicker">CURRENT TURN</div><div className="turn-value"><span className="turn-indicator" />{isSubmittingMove && isAiGame ? "AI is thinking..." : matchStatus === "synced" ? game.turn() === playerColor ? "Your move" : isAiGame ? "AI to move" : "Opponent's move" : `${game.turn() === "w" ? "White" : "Black"} to move`}</div>{game.isCheck() ? <div className="check-warning" role="alert"><AlertTriangle size={16} /><span>CHECK! {game.turn() === playerColor ? "Your" : "Opponent's"} king is under attack.</span></div> : <div className="turn-meta">Only legal moves can be played</div>}</div>}
          {matchStatus === "synced" && threeD.state === "allowed" && threeDInfo && <div className="station-panel three-d-panel"><div className="panel-kicker"><Crown size={12} /> 3D ARENA</div>{threeDInfo.is_premium ? <div className="turn-meta">Premium member · every game in 3D</div> : <div className="turn-meta">Free 3D trial · game {Math.min(threeDInfo.free_used, threeDInfo.free_limit)} of {threeDInfo.free_limit}{threeDInfo.free_remaining > 0 ? ` · ${threeDInfo.free_remaining} left` : " · this was your last one"}</div>}{!threeDInfo.is_premium && <Link to="/shop" className="three-d-upgrade">Go Premium</Link>}</div>}
          {matchStatus === "synced" && threeD.state === "denied" && <div className="station-panel three-d-panel three-d-locked"><div className="panel-kicker"><Crown size={12} /> 3D ARENA · PREMIUM</div><div className="turn-value">Your free 3D games are used</div><div className="turn-meta">Premium unlocks the 3D table, handshake intro, camera angles and the real clock buttons for every game.</div><Link to="/shop" className="three-d-upgrade">Unlock 3D in the shop</Link></div>}
          {drawClaimAvailable && <button className="draw-claim-button" type="button" onClick={handleClaimDraw} disabled={claimingDraw}><Handshake size={16} />{claimingDraw ? "Claiming draw..." : "Claim a draw"}</button>}
          <div className="station-panel history-panel"><div className="panel-heading"><span>Battle log</span><span>{Math.ceil(history.length / 2)} / 40</span></div><div className="history-list">{history.length ? history.map((move, index) => <span key={`${move}-${index}`}>{formatMove(move, index)}</span>) : <p>No moves yet. The arena is waiting.</p>}</div></div>
          <div className="station-panel theme-panel"><div className="panel-kicker">BOARD ATMOSPHERE</div><div className="theme-options">{themes.map((item) => <button key={item.id} type="button" className={theme === item.id ? "theme-option selected-theme" : "theme-option"} onClick={() => setTheme(item.id)}><span style={{ backgroundColor: item.color }} />{item.label}</button>)}</div></div>
          {!matchId && <button className="reset-button" type="button" onClick={resetGame}><RotateCcw size={16} /> Reset battle</button>}
          {matchStatus === "synced" && <button className="surrender-button" type="button" onClick={handleSurrender}><Flag size={16} /> Resign game</button>}
        </aside>
        <aside className="player-rail player-rail-bottom">
          <div className="player-card active-player">
            <AvatarBadge className="player-avatar-badge" avatar={yourPlayer?.avatar} name={yourPlayer?.username || "You"} size={48} />
            <div><strong>{yourPlayer?.username || "You"}</strong><span>{playerColor === "w" ? "White" : "Black"} · {yourPlayer?.rating ? `${yourPlayer.rating} ELO` : "Local player"}</span></div>
            <ClockChip clock={clock} receivedAt={clockAt} color={playerColor} label="You" />
          </div>
        </aside>
      </section>

      {isSearching && <div className="matchmaking-overlay" role="dialog" aria-modal="true" aria-labelledby="matchmaking-title">
        <section className="matchmaking-card">
          <div className="matchmaking-spinner"><LoaderCircle size={28} /></div>
          <p className="panel-kicker">QUICK MATCH</p>
          <h1 id="matchmaking-title">Searching for opponent</h1>
          <p className="matchmaking-description">Your game will start automatically as soon as another player is paired.</p>
          <div className="matchmaking-pair">
            <div><AvatarBadge avatar={yourPlayer?.avatar} name={yourPlayer?.username || "You"} size={56} /><strong>{yourPlayer?.username || "You"}</strong><small>{playerColor === "w" ? "White" : "Black"}</small></div>
            <span className="matchmaking-vs">VS</span>
            <div><span className="matchmaking-player-avatar matchmaking-opponent">?</span><strong>Opponent</strong><small>Waiting to join</small></div>
          </div>
          <div className="matchmaking-live"><span /> Queue is active · this board is locked until the match is ready</div>
          <button className="matchmaking-cancel" type="button" onClick={handleCancelSearch}>Cancel search</button>
        </section>
      </div>}

      {pendingPromotion && <div className="game-dialog-backdrop">
        <section className="game-dialog promotion-dialog" role="dialog" aria-modal="true" aria-labelledby="promotion-title">
          <p className="panel-kicker">PROMOTION</p>
          <h2 id="promotion-title">Choose a piece</h2>
          <div className="promotion-choices">
            {["q", "r", "b", "n"].map((piece) => <button key={piece} type="button" onClick={() => commitMove(pendingPromotion.from, pendingPromotion.to, piece)} aria-label={`Promote to ${({ q: "queen", r: "rook", b: "bishop", n: "knight" })[piece]}`}>
              <span className={`chess-piece piece-${playerColor}`}>{pieceGlyphs[playerColor][piece]}</span>
              <small>{({ q: "Queen", r: "Rook", b: "Bishop", n: "Knight" })[piece]}</small>
            </button>)}
          </div>
          <button className="game-dialog-secondary" type="button" onClick={() => setPendingPromotion(null)}>Cancel promotion</button>
        </section>
      </div>}

      {finalDialogVisible && <div className="game-dialog-backdrop game-over-backdrop">
        <section className="game-dialog game-over-dialog" role="alertdialog" aria-modal="true" aria-labelledby="game-over-title" aria-describedby="game-over-description">
          <div className={`game-over-icon ${finalResult === "draw" ? "game-over-draw" : winnerColor === playerColor ? "game-over-win" : "game-over-loss"}`}>
            {finalResult === "draw" ? <Handshake size={26} /> : winnerColor === playerColor ? <Trophy size={26} /> : <Flag size={24} />}
          </div>
          <p className="panel-kicker">{getTerminationLabel(finalTermination)}</p>
          <h2 id="game-over-title">{outcomeText}</h2>
          <p id="game-over-description">{finalTermination === "checkmate" ? "Checkmate. All legal moves are now disabled." : finalTermination === "resignation" ? "The match ended when a player resigned." : finalResult === "draw" ? "The game has ended as a draw." : "The match has ended."}</p>
          <div className="game-over-actions">
            {matchId && savedMoveCount > 0 && <Link to={`/review/${matchId}`} className="game-dialog-primary"><BookOpen size={16} /> Review game</Link>}
            {!matchId && <button className="game-dialog-primary" type="button" onClick={resetGame}><RotateCcw size={16} /> New local game</button>}
            {isAiGame && <Link to="/play-vs-ai" className="game-dialog-primary"><RotateCcw size={16} /> Play AI again</Link>}
            <Link to="/dashboard" className="game-dialog-secondary">Return to lobby</Link>
          </div>
        </section>
      </div>}
    </main>
  );
}

export default Game;