from django.contrib import admin
from .models import Fighter, PlayerProfile, MatchHistory


@admin.register(Fighter)
class FighterAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "title", "hp", "attack_power", "speed", "is_boss", "is_unlocked_by_default")
    list_editable = ("hp", "attack_power", "speed", "is_boss", "is_unlocked_by_default")


@admin.register(PlayerProfile)
class PlayerProfileAdmin(admin.ModelAdmin):
    list_display = ("user", "wins", "losses", "win_streak")


@admin.register(MatchHistory)
class MatchHistoryAdmin(admin.ModelAdmin):
    list_display = ("player", "player_fighter", "opponent_fighter", "result", "score", "played_at")
    list_filter = ("result", "played_at")