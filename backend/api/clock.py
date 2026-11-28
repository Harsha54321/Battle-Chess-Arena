"""Chess clock rules for timed matches.

The functions here only touch plain attributes of a match-like object
(``time_control_ms``, ``white_ms``, ``black_ms``, ``clock_side``,
``clock_started_at`` and ``awaiting_press``) so they can be unit-tested without
a database.

How the clock behaves (it mimics a real over-the-board clock):

* A move does not switch the clock. After moving, the mover must *press the
  clock*; until they do, their own time keeps running and the opponent may not
  move (``awaiting_press`` holds the colour that still has to press).
* The clock is idle until White presses after the first move, so the first move
  is free and the 3D introduction never costs anyone time.
* Against the AI the reply is computed immediately, so pressing resumes the
  human clock after a short simulated "think" delay (``AI_THINK_MS``) and the
  AI's own clock is only decorative.
"""

from datetime import timedelta

ALLOWED_TIME_CONTROLS = (180, 300, 600, 900)  # seconds per side
DEFAULT_TIME_CONTROL = 600
AI_THINK_MS = 2500
AI_MIN_MS = 1000

WHITE = 'w'
BLACK = 'b'


def other(color):
	return BLACK if color == WHITE else WHITE


def _elapsed_ms(started_at, now):
	if started_at is None:
		return 0
	return max(0, int((now - started_at).total_seconds() * 1000))


def _stored_ms(match, color):
	return match.white_ms if color == WHITE else match.black_ms


def _set_ms(match, color, value):
	value = max(0, int(value))
	if color == WHITE:
		match.white_ms = value
	else:
		match.black_ms = value


def remaining_ms(match, color, now):
	"""Time left for ``color`` at ``now`` including the running clock."""
	remaining = _stored_ms(match, color)
	if match.clock_side == color:
		remaining -= _elapsed_ms(match.clock_started_at, now)
	return max(0, remaining)


def _charge_running_side(match, now):
	side = match.clock_side
	if side:
		_set_ms(match, side, remaining_ms(match, side, now))
	return side


def init_clock(match, seconds):
	"""Give a new match a full clock for both sides (0 disables the clock)."""
	match.time_control_ms = seconds * 1000
	match.white_ms = match.time_control_ms
	match.black_ms = match.time_control_ms
	match.clock_side = ''
	match.clock_started_at = None
	match.awaiting_press = ''


def on_move(match, mover):
	"""A move was played: the mover now has to press the clock."""
	if match.time_control_ms:
		match.awaiting_press = mover


def press(match, color, now, vs_ai=False):
	"""Press the clock for ``color``. Returns ``None`` or an error code."""
	if not match.time_control_ms:
		return 'no_clock'
	if match.awaiting_press != color:
		return 'not_awaiting'
	_charge_running_side(match, now)
	if vs_ai:
		ai_color = other(color)
		_set_ms(match, ai_color, max(AI_MIN_MS, _stored_ms(match, ai_color) - AI_THINK_MS))
		match.clock_side = color
		match.clock_started_at = now + timedelta(milliseconds=AI_THINK_MS)
	else:
		match.clock_side = other(color)
		match.clock_started_at = now
	match.awaiting_press = ''
	return None


def stop(match, now):
	"""Freeze the clock (game over)."""
	_charge_running_side(match, now)
	match.clock_side = ''
	match.clock_started_at = None
	match.awaiting_press = ''


def flagged_color(match, now):
	"""Return the colour whose time ran out, or ``None``."""
	if not match.time_control_ms or not match.clock_side:
		return None
	if remaining_ms(match, match.clock_side, now) <= 0:
		return match.clock_side
	return None


def serialize(match, now):
	"""Clock snapshot for the API. Times are the remaining ms at ``now``."""
	if not match.time_control_ms:
		return None
	delay_ms = 0
	if match.clock_side and match.clock_started_at is not None:
		delay_ms = max(0, int((match.clock_started_at - now).total_seconds() * 1000))
	return {
		'time_control_ms': match.time_control_ms,
		'white_ms': remaining_ms(match, WHITE, now),
		'black_ms': remaining_ms(match, BLACK, now),
		'running': match.clock_side,
		'delay_ms': delay_ms,
		'awaiting_press': match.awaiting_press,
	}
