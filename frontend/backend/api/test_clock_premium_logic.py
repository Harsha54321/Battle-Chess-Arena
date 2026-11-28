"""Database-free tests for the chess clock and premium rules."""

import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from . import clock
from . import premium

T0 = datetime(2026, 1, 1, 12, 0, 0, tzinfo=timezone.utc)


def at(seconds):
	return T0 + timedelta(seconds=seconds)


def new_match(seconds=300):
	match = SimpleNamespace(
		time_control_ms=0, white_ms=0, black_ms=0,
		clock_side='', clock_started_at=None, awaiting_press='',
	)
	clock.init_clock(match, seconds)
	return match


class ClockTests(unittest.TestCase):
	def test_new_clock_is_full_and_idle(self):
		match = new_match(300)
		self.assertEqual(clock.serialize(match, at(0)), {
			'time_control_ms': 300000, 'white_ms': 300000, 'black_ms': 300000,
			'running': '', 'delay_ms': 0, 'awaiting_press': '',
		})
		self.assertIsNone(clock.flagged_color(match, at(10_000)))

	def test_clock_disabled_when_no_time_control(self):
		match = new_match(0)
		self.assertIsNone(clock.serialize(match, at(0)))
		self.assertEqual(clock.press(match, 'w', at(0)), 'no_clock')
		clock.on_move(match, 'w')
		self.assertEqual(match.awaiting_press, '')

	def test_first_press_is_free_and_starts_blacks_clock(self):
		match = new_match(300)
		clock.on_move(match, 'w')
		self.assertEqual(match.awaiting_press, 'w')
		# White thinks for a long time before pressing: nothing is charged yet.
		self.assertIsNone(clock.press(match, 'w', at(40)))
		self.assertEqual(match.white_ms, 300000)
		self.assertEqual((match.clock_side, match.awaiting_press), ('b', ''))
		self.assertEqual(clock.remaining_ms(match, 'b', at(55)), 285000)

	def test_pressing_charges_the_player_who_pressed(self):
		match = new_match(300)
		clock.on_move(match, 'w')
		clock.press(match, 'w', at(0))
		clock.on_move(match, 'b')
		# Black moved at 20s but only presses at 26s: 26s are charged.
		self.assertIsNone(clock.press(match, 'b', at(26)))
		self.assertEqual(match.black_ms, 274000)
		self.assertEqual(match.clock_side, 'w')
		self.assertEqual(clock.remaining_ms(match, 'w', at(30)), 296000)

	def test_cannot_press_out_of_turn_or_twice(self):
		match = new_match(300)
		self.assertEqual(clock.press(match, 'w', at(0)), 'not_awaiting')
		clock.on_move(match, 'w')
		self.assertEqual(clock.press(match, 'b', at(1)), 'not_awaiting')
		self.assertIsNone(clock.press(match, 'w', at(2)))
		self.assertEqual(clock.press(match, 'w', at(3)), 'not_awaiting')

	def test_flag_detection_and_stop(self):
		match = new_match(180)
		clock.on_move(match, 'w')
		clock.press(match, 'w', at(0))
		self.assertIsNone(clock.flagged_color(match, at(179)))
		self.assertEqual(clock.flagged_color(match, at(181)), 'b')
		self.assertEqual(clock.remaining_ms(match, 'b', at(500)), 0)
		clock.stop(match, at(181))
		self.assertEqual((match.clock_side, match.black_ms), ('', 0))
		self.assertIsNone(clock.flagged_color(match, at(999)))

	def test_stop_charges_running_side_and_clears_pending_press(self):
		match = new_match(300)
		clock.on_move(match, 'w')
		clock.press(match, 'w', at(0))
		clock.on_move(match, 'b')
		clock.stop(match, at(12))
		self.assertEqual(match.black_ms, 288000)
		self.assertEqual(match.awaiting_press, '')

	def test_vs_ai_press_resumes_human_clock_after_ai_think_delay(self):
		match = new_match(300)
		clock.on_move(match, 'w')
		self.assertIsNone(clock.press(match, 'w', at(100), vs_ai=True))
		self.assertEqual(match.clock_side, 'w')
		self.assertEqual(match.black_ms, 300000 - clock.AI_THINK_MS)
		snapshot = clock.serialize(match, at(100))
		self.assertEqual(snapshot['delay_ms'], clock.AI_THINK_MS)
		self.assertEqual(snapshot['white_ms'], 300000)
		# The human's time does not run while the AI is "thinking".
		self.assertEqual(clock.remaining_ms(match, 'w', at(101)), 300000)
		self.assertEqual(clock.remaining_ms(match, 'w', at(104.5)), 298000)
		# The next press charges the human only for the time after the delay.
		clock.on_move(match, 'w')
		clock.press(match, 'w', at(110), vs_ai=True)
		self.assertEqual(match.white_ms, 300000 - 7500)

	def test_ai_clock_never_reaches_zero(self):
		match = new_match(180)
		match.black_ms = 1500
		clock.on_move(match, 'w')
		clock.press(match, 'w', at(0), vs_ai=True)
		self.assertEqual(match.black_ms, clock.AI_MIN_MS)
		self.assertIsNone(clock.flagged_color(match, at(0)))

	def test_allowed_time_controls_are_minutes(self):
		self.assertIn(clock.DEFAULT_TIME_CONTROL, clock.ALLOWED_TIME_CONTROLS)
		self.assertTrue(all(value % 60 == 0 for value in clock.ALLOWED_TIME_CONTROLS))


class PremiumTests(unittest.TestCase):
	def test_plan_catalog_prices(self):
		plans = {plan['id']: plan for plan in premium.plan_catalog()}
		self.assertEqual(set(plans), {'monthly', 'yearly', 'lifetime'})
		self.assertEqual(plans['monthly']['price_inr'], 99)
		self.assertLess(plans['yearly']['price_paise'], plans['monthly']['price_paise'] * 12)

	def test_extend_premium_stacks_on_an_active_plan(self):
		self.assertEqual(premium.extend_premium(None, at(0), 30), at(0) + timedelta(days=30))
		active_until = at(0) + timedelta(days=10)
		self.assertEqual(premium.extend_premium(active_until, at(0), 30), active_until + timedelta(days=30))
		expired = at(0) - timedelta(days=5)
		self.assertEqual(premium.extend_premium(expired, at(0), 30), at(0) + timedelta(days=30))

	def test_card_payment_rules(self):
		label, error, status = premium.check_demo_payment('card', {'card_last4': '4242'})
		self.assertEqual((label, error, status), ('Card •••• 4242', None, None))
		self.assertEqual(premium.check_demo_payment('card', {'card_last4': '0002'})[2], 402)
		self.assertEqual(premium.check_demo_payment('card', {'card_last4': '12'})[2], 400)
		self.assertEqual(premium.check_demo_payment('card', {'card_last4': 4242})[2], 400)
		self.assertEqual(premium.check_demo_payment('card', None)[2], 400)

	def test_upi_payment_rules_and_masking(self):
		label, error, status = premium.check_demo_payment('upi', {'upi_id': ' Harsha.R@okbank '})
		self.assertEqual((label, error, status), ('UPI ha***@okbank', None, None))
		self.assertNotIn('harsha.r', label)
		self.assertEqual(premium.check_demo_payment('upi', {'upi_id': 'fail@okbank'})[2], 402)
		self.assertEqual(premium.check_demo_payment('upi', {'upi_id': 'no-at-sign'})[2], 400)
		self.assertEqual(premium.check_demo_payment('upi', {})[2], 400)

	def test_netbanking_and_unknown_methods(self):
		self.assertEqual(premium.check_demo_payment('netbanking', {'bank': 'SBI'})[0], 'Net banking SBI')
		self.assertEqual(premium.check_demo_payment('netbanking', {'bank': 'XYZ'})[2], 400)
		self.assertEqual(premium.check_demo_payment('bitcoin', {})[2], 400)


if __name__ == '__main__':
	unittest.main()
