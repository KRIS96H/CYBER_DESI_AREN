import json
from django.shortcuts import render, redirect, get_object_or_404
from django.contrib.auth.decorators import login_required
from django.contrib.auth.forms import UserCreationForm
from django.http import JsonResponse
from django.views.decorators.http import require_POST
from .models import Fighter, PlayerProfile, MatchHistory


def get_or_create_profile(user):
    profile, _ = PlayerProfile.objects.get_or_create(user=user)
    # Ensure default fighters are unlocked
    default_fighters = Fighter.objects.filter(is_unlocked_by_default=True)
    profile.unlocked_fighters.add(*default_fighters)
    return profile


def home(request):
    return render(request, "arena/home.html")


def register(request):
    if request.method == "POST":
        form = UserCreationForm(request.POST)
        if form.is_valid():
            user = form.save()
            get_or_create_profile(user)
            return redirect("login")
    else:
        form = UserCreationForm()
    return render(request, "arena/register.html", {"form": form})


@login_required
def select_fighter(request):
    profile = get_or_create_profile(request.user)
    fighters = Fighter.objects.all().order_by("is_boss", "id")
    unlocked_ids = list(profile.unlocked_fighters.values_list("id", flat=True))
    return render(request, "arena/select.html", {
        "fighters": fighters,
        "unlocked_ids": unlocked_ids,
        "profile": profile,
    })


@login_required
def fight_arena(request):
    p1_id = request.GET.get("p1")
    p2_id = request.GET.get("p2")
    mode = request.GET.get("mode", "cpu")        # "cpu" or "2p"
    difficulty = request.GET.get("diff", "normal")
    stage = request.GET.get("stage", "chowk")

    p1 = get_object_or_404(Fighter, id=p1_id)
    p2 = get_object_or_404(Fighter, id=p2_id)

    return render(request, "arena/fight.html", {
        "p1": p1,
        "p2": p2,
        "mode": mode,
        "difficulty": difficulty,
        "stage": stage,
    })


@login_required
@require_POST
def save_match(request):
    data = json.loads(request.body)
    p1 = get_object_or_404(Fighter, id=data.get("p1_id"))
    p2 = get_object_or_404(Fighter, id=data.get("p2_id"))
    result = data.get("result")  # "WIN" or "LOSS"
    score = int(data.get("score", 0))

    MatchHistory.objects.create(
        player=request.user,
        player_fighter=p1,
        opponent_fighter=p2,
        result=result,
        score=score,
    )

    profile = get_or_create_profile(request.user)
    unlocked_new = None
    if result == "WIN":
        profile.wins += 1
        profile.win_streak += 1
        if p2.is_boss and p2 not in profile.unlocked_fighters.all():
            profile.unlocked_fighters.add(p2)
            unlocked_new = p2.name
    else:
        profile.losses += 1
        profile.win_streak = 0
    profile.save()

    return JsonResponse({"status": "ok", "unlocked": unlocked_new})


def leaderboard(request):
    top_players = PlayerProfile.objects.select_related("user").order_by("-wins", "-win_streak")[:10]
    recent_matches = MatchHistory.objects.select_related("player", "player_fighter", "opponent_fighter").order_by("-played_at")[:15]
    return render(request, "arena/leaderboard.html", {
        "top_players": top_players,
        "recent_matches": recent_matches,
    })
    
    
@login_required
def select_fighter(request):
    profile = get_or_create_profile(request.user)
    fighters = Fighter.objects.all().order_by("is_boss", "id")
    unlocked_ids = list(profile.unlocked_fighters.values_list("id", flat=True))
    return render(request, "arena/select.html", {
        "fighters": fighters,
        "unlocked_ids": unlocked_ids,
        "profile": profile,
    })