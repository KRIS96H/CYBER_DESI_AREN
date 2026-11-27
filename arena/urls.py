from django.urls import path
from . import views

urlpatterns = [
    path("", views.home, name="home"),
    path("register/", views.register, name="register"),
    path("select/", views.select_fighter, name="select_fighter"),
    path("fight/", views.fight_arena, name="fight_arena"),
    path("save-match/", views.save_match, name="save_match"),
    path("leaderboard/", views.leaderboard, name="leaderboard"),
]