import hashlib
import json
import secrets
from datetime import timedelta

from django.test import TestCase, override_settings
from django.utils import timezone

from .models import GameMatch, PaymentRecord, PlayerProfile, PlayerSession, ThreeDGameAccess


class ApiTestCase(TestCase):
	def authenticate_as(self, player):
		token = secrets.token_urlsafe(32)
		PlayerSession.objects.create(
			player=player,
			token_hash=hashlib.sha256(token.encode('utf-8')).hexdigest(),
			expires_at=timezone.now() + timedelta(days=30),
		)
		self.client.defaults['HTTP_AUTHORIZATION'] = f'Bearer {token}'

	def post(self, path, body=None):
		return self.client.post(
			path,
			data=json.dumps(body or {}),
			content_type='application/json',
		)

	def timed_match(self, seconds=300, **options):
		white = options.pop('white', None) or PlayerProfile.objects.create(username=f'White{secrets.token_hex(3)}')
		black = options.pop('black', None) or PlayerProfile.objects.create(username=f'Black{secrets.token_hex(3)}')
		match = GameMatch.objects.create(
			white_player=white,
			black_player=black,
			status=GameMatch.Status.ACTIVE,
			time_control_ms=seconds * 1000,
			white_ms=seconds * 1000,
			black_ms=seconds * 1000,
			**options,
		)
		return match, white, black


class ChessClockApiTests(ApiTestCase):
	def test_timed_ai_match_starts_with_a_full_idle_clock(self):
		player = PlayerProfile.objects.create(username='ClockAiPlayer')
		self.authenticate_as(player)
		response = self.post('/api/matches/', {'player_id': str(player.id), 'mode': 'ai', 'time_control': 300})
		self.assertEqual(response.status_code, 201)
		self.assertEqual(response.json()['match']['clock'], {
			'time_control_ms': 300000,
			'white_ms': 300000,
			'black_ms': 300000,
			'running': '',
			'delay_ms': 0,
			'awaiting_press': '',
		})

	def test_match_without_time_control_has_no_clock(self):
		player = PlayerProfile.objects.create(username='NoClockPlayer')
		self.authenticate_as(player)
		response = self.post('/api/matches/', {'player_id': str(player.id), 'mode': 'ai'})
		self.assertEqual(response.status_code, 201)
		self.assertIsNone(response.json()['match']['clock'])

	def test_unsupported_time_controls_are_rejected(self):
		player = PlayerProfile.objects.create(username='BadClockPlayer')
		self.authenticate_as(player)
		for value in (301, -5, True, '300', 1.5):
			response = self.post('/api/matches/', {'mode': 'ai', 'time_control': value})
			self.assertEqual(response.status_code, 400, msg=repr(value))

	def test_quick_match_only_pairs_players_with_the_same_time_control(self):
		first = PlayerProfile.objects.create(username='QueueFirst')
		second = PlayerProfile.objects.create(username='QueueSecond')
		third = PlayerProfile.objects.create(username='QueueThird')
		self.authenticate_as(first)
		waiting = self.post('/api/matches/', {'mode': 'quick_match', 'time_control': 300}).json()['match']
		self.assertEqual(waiting['status'], 'waiting')

		self.authenticate_as(second)
		other_clock = self.post('/api/matches/', {'mode': 'quick_match', 'time_control': 600}).json()['match']
		self.assertEqual(other_clock['status'], 'waiting')
		self.assertNotEqual(other_clock['id'], waiting['id'])

		self.authenticate_as(third)
		paired = self.post('/api/matches/', {'mode': 'quick_match', 'time_control': 300}).json()['match']
		self.assertEqual(paired['status'], 'active')
		self.assertEqual(paired['id'], waiting['id'])
		self.assertEqual(paired['clock']['white_ms'], 300000)

	def test_opponent_must_wait_until_the_mover_presses_the_clock(self):
		match, white, black = self.timed_match()
		self.authenticate_as(white)
		moved = self.post(f'/api/matches/{match.id}/moves/', {'from': 'e2', 'to': 'e4'})
		self.assertEqual(moved.status_code, 201)
		self.assertEqual(moved.json()['match']['clock']['awaiting_press'], 'w')

		self.authenticate_as(black)
		blocked = self.post(f'/api/matches/{match.id}/moves/', {'from': 'e7', 'to': 'e5'})
		self.assertEqual(blocked.status_code, 409)
		self.assertIn('opponent to press', blocked.json()['error'])

		self.authenticate_as(white)
		pressed = self.post(f'/api/matches/{match.id}/clock/press/')
		self.assertEqual(pressed.status_code, 200)
		clock = pressed.json()['match']['clock']
		self.assertEqual((clock['running'], clock['awaiting_press']), ('b', ''))
		self.assertEqual(clock['white_ms'], 300000)

		self.authenticate_as(black)
		allowed = self.post(f'/api/matches/{match.id}/moves/', {'from': 'e7', 'to': 'e5'})
		self.assertEqual(allowed.status_code, 201)
		self.assertEqual(allowed.json()['match']['clock']['awaiting_press'], 'b')

	def test_pressing_before_moving_or_twice_is_rejected(self):
		match, white, black = self.timed_match()
		self.authenticate_as(white)
		self.assertEqual(self.post(f'/api/matches/{match.id}/clock/press/').status_code, 409)
		self.post(f'/api/matches/{match.id}/moves/', {'from': 'd2', 'to': 'd4'})
		self.assertEqual(self.post(f'/api/matches/{match.id}/clock/press/').status_code, 200)
		self.assertEqual(self.post(f'/api/matches/{match.id}/clock/press/').status_code, 409)

	def test_untimed_matches_do_not_need_the_clock(self):
		white = PlayerProfile.objects.create(username='UntimedWhite')
		black = PlayerProfile.objects.create(username='UntimedBlack')
		match = GameMatch.objects.create(white_player=white, black_player=black, status=GameMatch.Status.ACTIVE)
		self.authenticate_as(white)
		self.assertEqual(self.post(f'/api/matches/{match.id}/moves/', {'from': 'e2', 'to': 'e4'}).status_code, 201)
		self.authenticate_as(black)
		self.assertEqual(self.post(f'/api/matches/{match.id}/moves/', {'from': 'e7', 'to': 'e5'}).status_code, 201)
		self.assertEqual(self.post(f'/api/matches/{match.id}/clock/press/').status_code, 409)

	def test_ai_match_requires_pressing_before_the_next_move(self):
		player = PlayerProfile.objects.create(username='ClockVsAi')
		self.authenticate_as(player)
		match = self.post('/api/matches/', {'mode': 'ai', 'time_control': 600}).json()['match']
		moved = self.post(f"/api/matches/{match['id']}/moves/", {'from': 'e2', 'to': 'e4'})
		self.assertEqual(moved.status_code, 201)
		self.assertEqual(len(moved.json()['match']['moves']), 2)
		self.assertEqual(moved.json()['match']['clock']['awaiting_press'], 'w')

		blocked = self.post(f"/api/matches/{match['id']}/moves/", {'from': 'd2', 'to': 'd4'})
		self.assertEqual(blocked.status_code, 409)
		self.assertIn('Press your clock', blocked.json()['error'])

		pressed = self.post(f"/api/matches/{match['id']}/clock/press/")
		self.assertEqual(pressed.status_code, 200)
		clock = pressed.json()['match']['clock']
		self.assertEqual((clock['running'], clock['awaiting_press']), ('w', ''))
		self.assertGreater(clock['delay_ms'], 0)
		self.assertLess(clock['black_ms'], 600000)

	def test_flagging_ends_the_match_on_time(self):
		match, white, black = self.timed_match(seconds=300)
		match.clock_side = 'b'
		match.clock_started_at = timezone.now() - timedelta(minutes=10)
		match.save()
		self.authenticate_as(white)
		response = self.post(f'/api/matches/{match.id}/clock/flag/')
		self.assertEqual(response.status_code, 200)
		data = response.json()
		self.assertTrue(data['timed_out'])
		self.assertEqual(data['match']['status'], 'completed')
		self.assertEqual(data['match']['result'], 'white_wins')
		self.assertEqual(data['match']['termination'], 'timeout')
		self.assertEqual(data['match']['clock']['black_ms'], 0)
		self.assertEqual(data['match']['clock']['running'], '')

		again = self.post(f'/api/matches/{match.id}/clock/flag/')
		self.assertFalse(again.json()['timed_out'])

	def test_flag_check_does_nothing_while_time_remains(self):
		match, white, black = self.timed_match(seconds=300)
		match.clock_side = 'w'
		match.clock_started_at = timezone.now() - timedelta(seconds=5)
		match.save()
		self.authenticate_as(black)
		data = self.post(f'/api/matches/{match.id}/clock/flag/').json()
		self.assertFalse(data['timed_out'])
		self.assertEqual(data['match']['status'], 'active')
		self.assertEqual(data['match']['clock']['running'], 'w')

	def test_match_detail_and_moves_settle_expired_clocks(self):
		match, white, black = self.timed_match(seconds=180)
		match.clock_side = 'w'
		match.clock_started_at = timezone.now() - timedelta(minutes=5)
		match.save()
		self.authenticate_as(white)
		late_move = self.post(f'/api/matches/{match.id}/moves/', {'from': 'e2', 'to': 'e4'})
		self.assertEqual(late_move.status_code, 409)
		self.assertEqual(late_move.json()['match']['result'], 'black_wins')

		other, other_white, other_black = self.timed_match(seconds=180)
		other.clock_side = 'b'
		other.clock_started_at = timezone.now() - timedelta(minutes=5)
		other.save()
		self.authenticate_as(other_black)
		detail = self.client.get(f'/api/matches/{other.id}/')
		self.assertEqual(detail.status_code, 200)
		self.assertEqual(detail.json()['match']['status'], 'completed')
		self.assertEqual(detail.json()['match']['result'], 'white_wins')

	def test_only_participants_can_press_or_flag(self):
		match, white, black = self.timed_match()
		stranger = PlayerProfile.objects.create(username='ClockStranger')
		self.authenticate_as(stranger)
		self.assertEqual(self.post(f'/api/matches/{match.id}/clock/press/').status_code, 403)
		self.assertEqual(self.post(f'/api/matches/{match.id}/clock/flag/').status_code, 403)

	def test_resigning_freezes_the_clock(self):
		match, white, black = self.timed_match()
		match.clock_side = 'w'
		match.clock_started_at = timezone.now() - timedelta(seconds=30)
		match.save()
		self.authenticate_as(white)
		response = self.post(f'/api/matches/{match.id}/surrender/')
		self.assertEqual(response.status_code, 200)
		clock = response.json()['match']['clock']
		self.assertEqual(clock['running'], '')
		self.assertLessEqual(clock['white_ms'], 270500)


class PremiumApiTests(ApiTestCase):
	def checkout(self, player, **body):
		self.authenticate_as(player)
		return self.post(f'/api/players/{player.id}/premium/demo-checkout/', body)

	def test_plans_are_public_and_flag_demo_mode(self):
		response = self.client.get('/api/premium/plans/')
		self.assertEqual(response.status_code, 200)
		data = response.json()
		self.assertEqual({plan['id'] for plan in data['plans']}, {'monthly', 'yearly', 'lifetime'})
		self.assertTrue(data['demo_payments'])
		self.assertEqual(data['free_3d_limit'], 2)

	def test_card_checkout_activates_premium_and_stores_only_a_masked_label(self):
		player = PlayerProfile.objects.create(username='CardBuyer')
		self.assertFalse(player.is_premium)
		response = self.checkout(player, plan='monthly', method='card', card_last4='4242', card_number='4242424242424242')
		self.assertEqual(response.status_code, 201)
		data = response.json()
		self.assertTrue(data['premium']['is_premium'])
		self.assertTrue(data['player']['is_premium'])
		self.assertTrue(data['three_d']['can_use_3d'])
		self.assertTrue(data['receipt']['reference'].startswith('DEMO-'))
		self.assertTrue(data['receipt']['is_demo'])
		self.assertEqual(data['receipt']['amount_inr'], 99)
		player.refresh_from_db()
		self.assertTrue(player.is_premium)
		self.assertEqual(player.premium_plan, 'monthly')
		payment = PaymentRecord.objects.get(player=player)
		self.assertEqual(payment.method_label, 'Card •••• 4242')
		self.assertNotIn('4242424242424242', json.dumps(data))

	def test_upi_and_netbanking_checkout(self):
		upi_player = PlayerProfile.objects.create(username='UpiBuyer')
		response = self.checkout(upi_player, plan='yearly', method='upi', upi_id='buyer@okbank')
		self.assertEqual(response.status_code, 201)
		self.assertEqual(response.json()['receipt']['method_label'], 'UPI bu***@okbank')
		bank_player = PlayerProfile.objects.create(username='BankBuyer')
		response = self.checkout(bank_player, plan='lifetime', method='netbanking', bank='SBI')
		self.assertEqual(response.status_code, 201)

	def test_declined_and_invalid_payments_do_not_grant_premium(self):
		player = PlayerProfile.objects.create(username='DeclinedBuyer')
		self.assertEqual(self.checkout(player, plan='monthly', method='card', card_last4='0002').status_code, 402)
		self.assertEqual(self.checkout(player, plan='monthly', method='upi', upi_id='fail@okbank').status_code, 402)
		self.assertEqual(self.checkout(player, plan='monthly', method='card', card_last4='42').status_code, 400)
		self.assertEqual(self.checkout(player, plan='gold', method='card', card_last4='4242').status_code, 400)
		self.assertEqual(self.checkout(player, plan='monthly', method='bitcoin').status_code, 400)
		player.refresh_from_db()
		self.assertFalse(player.is_premium)
		self.assertEqual(PaymentRecord.objects.count(), 0)

	def test_buying_again_extends_the_current_plan(self):
		player = PlayerProfile.objects.create(username='RepeatBuyer')
		self.checkout(player, plan='monthly', method='card', card_last4='4242')
		player.refresh_from_db()
		first_until = player.premium_until
		self.checkout(player, plan='monthly', method='card', card_last4='4242')
		player.refresh_from_db()
		self.assertEqual(player.premium_until, first_until + timedelta(days=30))

	def test_checkout_requires_login_and_the_matching_player(self):
		player = PlayerProfile.objects.create(username='AuthBuyer')
		other = PlayerProfile.objects.create(username='OtherBuyer')
		self.authenticate_as(player)
		forbidden = self.post(f'/api/players/{other.id}/premium/demo-checkout/', {
			'plan': 'monthly', 'method': 'card', 'card_last4': '4242',
		})
		self.assertEqual(forbidden.status_code, 403)
		self.client.defaults.pop('HTTP_AUTHORIZATION', None)
		anonymous = self.post(f'/api/players/{player.id}/premium/demo-checkout/', {
			'plan': 'monthly', 'method': 'card', 'card_last4': '4242',
		})
		self.assertEqual(anonymous.status_code, 401)

	@override_settings(DEMO_PAYMENTS_ENABLED=False)
	def test_demo_checkout_can_be_disabled(self):
		player = PlayerProfile.objects.create(username='DisabledBuyer')
		response = self.checkout(player, plan='monthly', method='card', card_last4='4242')
		self.assertEqual(response.status_code, 403)
		player.refresh_from_db()
		self.assertFalse(player.is_premium)

	def test_premium_status_lists_recent_payments_and_demo_cancel_removes_premium(self):
		player = PlayerProfile.objects.create(username='StatusBuyer')
		self.checkout(player, plan='yearly', method='card', card_last4='4242')
		status = self.client.get(f'/api/players/{player.id}/premium/').json()
		self.assertTrue(status['premium']['is_premium'])
		self.assertEqual(status['premium']['premium_plan'], 'yearly')
		self.assertEqual(len(status['payments']), 1)
		cancelled = self.post(f'/api/players/{player.id}/premium/cancel/')
		self.assertEqual(cancelled.status_code, 200)
		self.assertFalse(cancelled.json()['premium']['is_premium'])

	def test_expired_premium_is_not_premium(self):
		player = PlayerProfile.objects.create(
			username='ExpiredBuyer',
			premium_until=timezone.now() - timedelta(days=1),
			premium_plan='monthly',
		)
		self.assertFalse(player.is_premium)
		self.authenticate_as(player)
		status = self.client.get(f'/api/players/{player.id}/premium/').json()
		self.assertFalse(status['premium']['is_premium'])
		self.assertEqual(status['premium']['premium_plan'], '')


class ThreeDAccessApiTests(ApiTestCase):
	def claim(self, player, match):
		self.authenticate_as(player)
		return self.post(f'/api/players/{player.id}/three-d/', {'match_id': str(match.id)})

	def active_match_for(self, player):
		opponent = PlayerProfile.objects.create(username=f'Opp{secrets.token_hex(3)}')
		return GameMatch.objects.create(
			white_player=player,
			black_player=opponent,
			status=GameMatch.Status.ACTIVE,
		)

	def test_free_players_get_exactly_two_3d_games(self):
		player = PlayerProfile.objects.create(username='FreeThreeD')
		self.authenticate_as(player)
		status = self.client.get(f'/api/players/{player.id}/three-d/').json()['three_d']
		self.assertEqual((status['free_used'], status['free_remaining'], status['can_use_3d']), (0, 2, True))

		first, second, third = (self.active_match_for(player) for _ in range(3))
		response = self.claim(player, first)
		self.assertEqual(response.status_code, 200)
		self.assertEqual((response.json()['allowed'], response.json()['reason']), (True, 'free_quota'))

		repeat = self.claim(player, first).json()
		self.assertEqual((repeat['allowed'], repeat['reason']), (True, 'already_granted'))
		self.assertEqual(repeat['three_d']['free_used'], 1)

		self.assertTrue(self.claim(player, second).json()['allowed'])
		blocked = self.claim(player, third).json()
		self.assertEqual((blocked['allowed'], blocked['reason']), (False, 'quota_exhausted'))
		self.assertFalse(blocked['three_d']['can_use_3d'])
		self.assertEqual(blocked['three_d']['free_used'], 2)
		# A game that was already granted stays playable in 3D after the quota is used.
		self.assertTrue(self.claim(player, first).json()['allowed'])

	def test_premium_players_are_never_limited_and_do_not_use_the_free_quota(self):
		player = PlayerProfile.objects.create(
			username='PremiumThreeD',
			premium_until=timezone.now() + timedelta(days=30),
			premium_plan='monthly',
		)
		for _ in range(4):
			data = self.claim(player, self.active_match_for(player)).json()
			self.assertEqual((data['allowed'], data['reason']), (True, 'premium'))
		self.assertEqual(ThreeDGameAccess.objects.filter(player=player, free=True).count(), 0)
		self.assertEqual(data['three_d']['free_used'], 0)

	def test_claim_requires_an_active_match_the_player_belongs_to(self):
		player = PlayerProfile.objects.create(username='ClaimPlayer')
		stranger = PlayerProfile.objects.create(username='ClaimStranger')
		waiting = GameMatch.objects.create(white_player=player, mode='quick_match', status=GameMatch.Status.WAITING)
		self.assertEqual(self.claim(player, waiting).status_code, 409)
		active = self.active_match_for(player)
		self.assertEqual(self.claim(stranger, active).status_code, 403)
		self.authenticate_as(player)
		self.assertEqual(self.post(f'/api/players/{player.id}/three-d/', {}).status_code, 400)
		self.assertEqual(ThreeDGameAccess.objects.count(), 0)
