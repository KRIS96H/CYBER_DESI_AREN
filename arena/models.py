from django.db import models
from django.contrib.auth.models import User


class Fighter(models.Model):
    name = models.CharField(max_length=50)
    title = models.CharField(max_length=100)
    super_name = models.CharField(max_length=80)
    primary_color = models.CharField(max_length=7, default="#00f0ff")  # Hex color
    hp = models.PositiveIntegerField(default=100)
    attack_power = models.PositiveIntegerField(default=10)
    speed = models.PositiveIntegerField(default=6)
    is_boss = models.BooleanField(default=False)
    is_unlocked_by_default = models.BooleanField(default=True)

    def __str__(self):
        return f"{self.name} ({self.title})"


class PlayerProfile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE)
    wins = models.PositiveIntegerField(default=0)
    losses = models.PositiveIntegerField(default=0)
    win_streak = models.PositiveIntegerField(default=0)
    unlocked_fighters = models.ManyToManyField(Fighter, blank=True)

    def __str__(self):
        return f"{self.user.username} - {self.wins}W / {self.losses}L"


class MatchHistory(models.Model):
    RESULT_CHOICES = [
        ("WIN", "Win"),
        ("LOSS", "Loss"),
    ]
    player = models.ForeignKey(User, on_delete=models.CASCADE)
    player_fighter = models.ForeignKey(Fighter, on_delete=models.CASCADE, related_name="player_matches")
    opponent_fighter = models.ForeignKey(Fighter, on_delete=models.CASCADE, related_name="opponent_matches")
    result = models.CharField(max_length=10, choices=RESULT_CHOICES)
    score = models.IntegerField(default=0)
    played_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.player.username}: {self.player_fighter.name} vs {self.opponent_fighter.name} ({self.result})"