from django.contrib import admin

from .models import GameMatch, GameMove, PaymentRecord, PlayerProfile, ThreeDGameAccess

@admin.register(PlayerProfile)
class PlayerProfileAdmin(admin.ModelAdmin):
	list_display = ('username', 'rating', 'level', 'coins', 'premium_plan', 'premium_until', 'is_suspended', 'created_at')
	list_filter = ('is_suspended', 'premium_plan')
	search_fields = ('username', 'id')
	readonly_fields = ('id', 'created_at', 'updated_at')


@admin.register(PaymentRecord)
class PaymentRecordAdmin(admin.ModelAdmin):
	list_display = ('reference', 'player', 'plan', 'amount_paise', 'method_label', 'is_demo', 'created_at')
	list_filter = ('is_demo', 'plan')
	search_fields = ('reference', 'player__username')


admin.site.register(GameMatch)
admin.site.register(GameMove)
admin.site.register(ThreeDGameAccess)
