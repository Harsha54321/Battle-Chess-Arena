"""Premium plans and the demo checkout rules (no real money is ever charged)."""

import re
from datetime import timedelta

FREE_3D_GAME_LIMIT = 2
CURRENCY = 'INR'

PLANS = {
	'monthly': {
		'id': 'monthly',
		'name': 'Premium Monthly',
		'price_paise': 9900,
		'days': 30,
		'tagline': 'Every game in the 3D arena',
	},
	'yearly': {
		'id': 'yearly',
		'name': 'Premium Yearly',
		'price_paise': 79900,
		'days': 365,
		'tagline': 'Save 33% compared with monthly',
		'badge': 'BEST VALUE',
	},
	'lifetime': {
		'id': 'lifetime',
		'name': 'Premium Lifetime',
		'price_paise': 199900,
		'days': 36500,
		'tagline': 'Pay once, play in 3D forever',
	},
}

DEMO_BANKS = ('HDFC', 'SBI', 'ICICI', 'AXIS')
# Test values that make the demo checkout fail, so the failure flow can be tried.
DECLINED_CARD_LAST4 = '0002'
DECLINED_UPI_PREFIX = 'fail@'

_UPI_PATTERN = re.compile(r'[a-z0-9._-]{2,64}@[a-z][a-z0-9]{1,31}')


def plan_catalog():
	return [
		{**plan, 'price_inr': plan['price_paise'] / 100}
		for plan in PLANS.values()
	]


def extend_premium(current_until, now, days):
	"""New expiry date: extends an active plan instead of overlapping it."""
	start = current_until if current_until and current_until > now else now
	return start + timedelta(days=days)


def check_demo_payment(method, details):
	"""Validate demo payment details.

	Returns ``(label, error, status)``; ``label`` is a masked description that is
	safe to store, ``error``/``status`` are set when the payment must be refused.
	Card numbers and UPI ids are never stored: the browser only sends the last
	four card digits and a masked UPI id is built here.
	"""
	if not isinstance(details, dict):
		details = {}
	if method == 'card':
		last4 = details.get('card_last4')
		if not isinstance(last4, str) or not re.fullmatch(r'\d{4}', last4):
			return None, 'Enter a valid card number.', 400
		if last4 == DECLINED_CARD_LAST4:
			return None, 'Your card was declined (demo test card).', 402
		return f'Card •••• {last4}', None, None
	if method == 'upi':
		upi_id = details.get('upi_id')
		upi_id = upi_id.strip().lower() if isinstance(upi_id, str) else ''
		if not _UPI_PATTERN.fullmatch(upi_id):
			return None, 'Enter a valid UPI ID, for example name@bank.', 400
		if upi_id.startswith(DECLINED_UPI_PREFIX):
			return None, 'The UPI request was declined (demo test ID).', 402
		name, _, handle = upi_id.partition('@')
		return f'UPI {name[:2]}***@{handle}', None, None
	if method == 'netbanking':
		bank = details.get('bank')
		if bank not in DEMO_BANKS:
			return None, 'Choose a bank.', 400
		return f'Net banking {bank}', None, None
	return None, 'Unsupported payment method.', 400
