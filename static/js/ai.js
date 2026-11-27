// =====================================================================
// CPU opponent AI
//
// Same entry point as before: updateAI(cpu, target, difficulty), called once
// per frame while the match is live. The AI sets cpu.vx / cpu.isBlocking and
// calls cpu.attack() / cpu.jump(), exactly like a player pressing keys.
//
// What it does now:
//  - Reads the opponent's attacks once, after a reaction delay, then commits
//    to blocking or backing out of range (instead of a coin flip every frame)
//  - Uses the real attack ranges, so it only swings when it can connect
//  - Punishes after the player whiffs, gets blocked, or finishes an attack
//  - Hovers just outside the player's reach, then steps in (footsies)
//  - Anti-airs jump-ins, jumps in itself, and jumps over you out of corners
//  - Uses Super at good moments (punish / mid-range) instead of at random
//  - Adapts: blocks more after it has been hit a few times
// =====================================================================

// Horizontal distance (between fighters' left edges) at which each attack can
// connect. Derived from the hitbox reach in fighter.js (reach + body width 56).
const AI_REACH = { punch: 114, kick: 132, super: 201 };

const AI_PROFILES = {
  //          react = frames before it reacts to an attack
  //          block = chance to block a read attack, guard = chance to turtle
  //          punish = chance to punish a recovering opponent
  easy:   { react: 22, block: 0.12, guard: 0.000, punish: 0.12, aggro: 0.022, speed: 0.50, antiAir: 0.00, jumpIn: 0.000, hover: 0.0, superRate: 0.004, retreat: 0.10, mistake: 0.25, wall: 0.010 },
  normal: { react: 9,  block: 0.40, guard: 0.020, punish: 0.45, aggro: 0.050, speed: 0.60, antiAir: 0.35, jumpIn: 0.004, hover: 0.5, superRate: 0.012, retreat: 0.40, mistake: 0.08, wall: 0.030 },
  hard:   { react: 4,  block: 0.68, guard: 0.050, punish: 0.80, aggro: 0.090, speed: 0.68, antiAir: 0.75, jumpIn: 0.007, hover: 0.8, superRate: 0.025, retreat: 0.60, mistake: 0.02, wall: 0.060 }
};

function newAIState() {
  return {
    t: 0,
    mode: "rush", modeUntil: 0, stopDist: 95, hoverDist: 150,
    seenAtk: false, atkStart: 0, blockDecided: false,
    blockUntil: 0, guardUntil: 0, dodgeUntil: 0, idleUntil: 0,
    recentHits: 0,
    airMove: false, airAttack: false,
    antiAirRoll: false, targetWasAir: false,
    punishSeen: false, punishGo: false,
    wasAttacking: false, retreatOnRecover: false
  };
}

function updateAI(cpu, target, difficulty) {
  const P = AI_PROFILES[difficulty] || AI_PROFILES.normal;
  const ai = cpu._ai || (cpu._ai = newAIState());
  ai.t++;

  cpu.vx = 0;
  cpu.isBlocking = false;
  if (cpu.hp <= 0) return;

  const worldW = typeof canvas !== "undefined" ? canvas.width : 960;
  const dx = target.x - cpu.x;
  const dist = Math.abs(dx);
  const dir = dx >= 0 ? 1 : -1;
  const speed = cpu.speed * P.speed;
  const hpFrac = cpu.hp / cpu.maxHp;
  const canAct = cpu.cooldown === 0 && cpu.attackTimer === 0;
  const targetRecovering = target.attackTimer === 0 && target.cooldown > 0;
  const pinned = (cpu.x < 40 && dir > 0) || (cpu.x > worldW - cpu.w - 40 && dir < 0);
  const walk = (d, mult = 1) => { cpu.vx = d * speed * mult; };

  // ---------- bookkeeping ----------
  if (cpu.hitFlash === 6) ai.recentHits = Math.min(4, ai.recentHits + 1);   // just got hit
  if (ai.t % 200 === 0 && ai.recentHits > 0) ai.recentHits--;

  const targetAttacking = target.attackTimer > 0;
  if (targetAttacking && !ai.seenAtk) { ai.seenAtk = true; ai.atkStart = ai.t; ai.blockDecided = false; }
  if (!targetAttacking) ai.seenAtk = false;

  if (!target.isGrounded && !ai.targetWasAir) ai.antiAirRoll = Math.random() < P.antiAir;
  ai.targetWasAir = !target.isGrounded;

  if (targetRecovering && !ai.punishSeen) { ai.punishSeen = true; ai.punishGo = Math.random() < P.punish; }
  if (!targetRecovering) ai.punishSeen = false;

  // ---------- committed to our own move ----------
  if (cpu.attackTimer > 0) { ai.wasAttacking = true; return; }
  if (ai.wasAttacking) {
    ai.wasAttacking = false;
    ai.retreatOnRecover = Math.random() < P.retreat;   // hit-and-run so we are not punished
  }
  if (cpu.cooldown === 0) ai.retreatOnRecover = false;

  // ---------- reading the opponent's attack ----------
  const facingMe = target.facing === -dir;
  if (targetAttacking && !ai.blockDecided && ai.t - ai.atkStart >= P.react) {
    ai.blockDecided = true;
    const reach = AI_REACH[target.attackType] || AI_REACH.punch;
    if (facingMe && dist < reach + 20) {
      const blockChance = Math.min(0.92, P.block + ai.recentHits * 0.07 + (hpFrac < 0.3 ? 0.12 : 0));
      if (Math.random() < blockChance) {
        ai.blockUntil = ai.t + target.attackTimer + 3;
      } else if (Math.random() < P.punish * 0.5 && !pinned) {
        ai.dodgeUntil = ai.t + 14;    // step back out of range so the attack whiffs
      }
    }
  }
  if (ai.t < ai.guardUntil && (dist > 190 || targetRecovering)) ai.guardUntil = 0;
  if (ai.t < ai.blockUntil || ai.t < ai.guardUntil) { cpu.isBlocking = true; return; }
  if (ai.t < ai.dodgeUntil) { walk(-dir, 1.3); return; }

  // Occasional hesitation (mostly on Easy)
  if (ai.t < ai.idleUntil) return;

  // ---------- already in the air (jump-in or jumping over) ----------
  if (!cpu.isGrounded && ai.airMove) {
    cpu.vx = dir * cpu.speed * 0.7;
    if (ai.airAttack && cpu.vy > 0 && dist < 110 && canAct) {
      cpu.attack("kick");
      ai.airAttack = false;
    }
    return;
  }
  if (cpu.isGrounded) ai.airMove = false;

  // ---------- punish: they whiffed, were blocked, or are recovering ----------
  if (targetRecovering && ai.punishGo && canAct && cpu.isGrounded) {
    if (cpu.shakti >= 100 && dist < 175 && Math.random() < 0.25) { cpu.attack("super"); return; }
    if (dist < 128) {
      if (Math.random() < 0.35) { cpu.attack(dist < 100 && Math.random() < 0.65 ? "punch" : "kick"); return; }
    } else if (dist < 210) {
      walk(dir, 1.25);   // close the gap while they cannot act
      return;
    }
  }

  // ---------- opponent is airborne ----------
  if (!target.isGrounded && dist < 170) {
    if (ai.antiAirRoll) {
      // Time a punch so its active frames meet them on the way down
      const landsOnUs = target.vy > 0 && target.y + target.h + target.vy * 5 >= cpu.y + 24;
      if (landsOnUs && dist < 105 && canAct) cpu.attack("punch");
    } else if (!pinned) {
      walk(-dir);        // back off so their jump-in whiffs, then punish
    }
    return;
  }

  // ---------- recovering from our own move ----------
  if (cpu.cooldown > 0) {
    if (ai.retreatOnRecover && !pinned) walk(-dir, 0.9);
    return;
  }

  // ---------- cornered: jump over them ----------
  if (pinned && dist < 110 && cpu.isGrounded && Math.random() < P.wall) {
    cpu.jump();
    ai.airMove = true;
    ai.airAttack = Math.random() < 0.5;
    return;
  }

  // ---------- neutral game ----------
  if (ai.t >= ai.modeUntil) {
    const r = Math.random();
    if (dist > 230) {
      ai.mode = "rush"; ai.modeUntil = ai.t + 20;
    } else if (difficulty !== "easy" && hpFrac < 0.25 && target.hp > cpu.hp && r < 0.5) {
      ai.mode = "retreat"; ai.modeUntil = ai.t + 30 + Math.random() * 30;
    } else if (ai.recentHits >= 2 && r < 0.4) {
      ai.mode = "guard"; ai.modeUntil = ai.t + 20 + Math.random() * 20;
    } else if (P.hover > 0 && r < P.hover * 0.5) {
      ai.mode = "hover"; ai.modeUntil = ai.t + 30 + Math.random() * 40;
      ai.hoverDist = 142 + Math.random() * 25;
    } else {
      ai.mode = "rush"; ai.modeUntil = ai.t + 25 + Math.random() * 35;
      ai.stopDist = 85 + Math.random() * 20;
    }
    if (Math.random() < P.mistake) ai.idleUntil = ai.t + 15 + Math.random() * 25;
    // Natural guard (turtling) when the player is close and ready
    if (dist < 150 && Math.random() < P.guard * 10) ai.guardUntil = ai.t + 12 + Math.random() * 18;
  }

  // Super at a good moment: mid range, opponent not guarding
  if (cpu.shakti >= 100 && canAct && dist > 105 && dist < 175 && !target.isBlocking && Math.random() < P.superRate) {
    cpu.attack("super");
    return;
  }

  const tryAttack = () => {
    if (!canAct || !cpu.isGrounded) return;
    if (target.isBlocking && Math.random() < 0.7) return;    // do not feed a guard
    if (Math.random() >= P.aggro) return;
    if (dist < 100) cpu.attack(Math.random() < 0.65 ? "punch" : "kick");
    else if (dist < 128) cpu.attack("kick");
    else if (Math.random() < P.mistake) cpu.attack("punch");  // whiff on purpose (Easy)
  };

  if (ai.mode === "rush") {
    if (dist > ai.stopDist) {
      // Jump-in from mid range
      if (dist > 170 && dist < 280 && cpu.isGrounded && !pinned && Math.random() < P.jumpIn) {
        cpu.jump();
        ai.airMove = true;
        ai.airAttack = Math.random() < 0.7;
        return;
      }
      walk(dir);
    } else {
      tryAttack();
    }
  } else if (ai.mode === "hover") {
    // Stay just outside their reach, poke at the edge, then step in
    if (dist < ai.hoverDist - 10) walk(-dir, 0.8);
    else if (dist > ai.hoverDist + 10) walk(dir, 0.8);
    if (dist < 128 && canAct && Math.random() < P.aggro * 0.5) cpu.attack("kick");
    if (Math.random() < 0.02) { ai.mode = "rush"; ai.stopDist = 85 + Math.random() * 20; }
  } else if (ai.mode === "retreat") {
    if (pinned) ai.mode = "rush";
    else walk(-dir);
  } else if (ai.mode === "guard") {
    cpu.isBlocking = true;
    if (Math.random() < 0.03) ai.modeUntil = 0;
  }
}