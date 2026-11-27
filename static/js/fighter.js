// ---------------------------------------------------------------
// Sprite animation data. Each entry is a list of [row, col] cells from the
// 5x5 sheet. The engine blends neighbouring cells together, so a few poses
// play as a smooth, many-frame animation.
// ---------------------------------------------------------------
const ANIM_DEFAULT = {
  idle:        [[0, 0], [0, 1], [0, 2], [0, 1]],
  run:         [[0, 3], [0, 1], [0, 4], [0, 1]],
  air:         [[2, 2]],
  block:       [[4, 2]],
  punch:       [[0, 2], [1, 0], [1, 1], [1, 2], [1, 2], [1, 3], [0, 2]],
  kick:        [[0, 2], [2, 1], [2, 0], [2, 0], [2, 1], [2, 3], [0, 2]],
  superCharge: [[0, 2], [3, 0], [3, 0], [3, 3], [3, 3]],
  superBlast:  [[3, 0], [3, 1], [3, 1], [3, 1], [3, 1], [0, 2]],
  hit:         [[4, 0], [4, 0], [4, 0], [0, 2]],
  ko:          [[4, 0], [4, 1], [4, 3]],
  superStyle:  "wave",   // "wave" = projectile cell, "dash" = lunge forward
  slash:       null      // optional effect-only cell played over a punch
};

const ANIM_PROFILES = {
  agni: {},
  // Shadow: cell (1,3) is only a slash effect, so it is drawn as an overlay
  // and the real recovery pose (1,4) is used instead.
  shadow: {
    punch: [[0, 2], [1, 0], [1, 1], [1, 2], [1, 2], [1, 4], [0, 2]],
    slash: { row: 1, col: 3, from: 0.36, to: 0.62 }
  },
  // Mech Guru: his kick frames are in the opposite order, (2,3) is cut off,
  // and his aura cell (3,3) has stray legs in it, so both are skipped.
  mech_guru: {
    kick: [[0, 2], [2, 0], [2, 1], [2, 1], [2, 0], [0, 2]],
    superCharge: [[0, 2], [3, 0], [3, 0], [3, 0], [3, 0]]
  },
  // Volt: his Super sheet is a dash, not a projectile.
  volt: {
    superCharge: [[0, 2], [3, 0], [3, 0], [3, 2], [3, 3]],
    ko: [[4, 0], [4, 3]],
    superStyle: "dash"
  }
};

function easeSmooth(t) { return t * t * (3 - 2 * t); }
// Hold each pose, then cross-fade quickly: avoids long double-image ghosting
function blendCurve(t) { return easeSmooth(Math.max(0, Math.min(1, (t - 0.35) / 0.3))); }
function cellFrame(k) { return { row: k[0], col: k[1] }; }

// Plays a list of cells once, from progress 0 to 1, blending neighbours.
function sampleSeq(keys, p) {
  if (keys.length === 1) return { a: keys[0], b: null, t: 0 };
  const x = Math.max(0, Math.min(0.9999, p)) * (keys.length - 1);
  const i = Math.floor(x);
  return { a: keys[i], b: keys[i + 1], t: blendCurve(x - i) };
}

// Plays a list of cells in a loop (idle, run).
function sampleLoop(keys, x) {
  const n = keys.length, base = Math.floor(x);
  return { a: keys[base % n], b: keys[(base + 1) % n], t: blendCurve(x - base) };
}

class Fighter {
  constructor({ x, y, config, facing }) {
    this.x = x;
    this.y = y;
    this.w = 56;
    this.h = 114;
    this.vx = 0;
    this.vy = 0;
    this.facing = facing; // 1 = right, -1 = left

    this.id = config.id;
    this.name = config.name;
    this.color = config.color || "#00f0ff";
    this.maxHp = config.maxHp;
    this.hp = config.maxHp;
    this.atk = config.atk;
    this.speed = config.speed;
    this.superName = config.superName;

    this.shakti = 0;
    this.isGrounded = false;
    this.isBlocking = false;
    this.attackType = null; // "punch" | "kick" | "super"
    this.attackTimer = 0;
    this.attackDuration = 1;
    this.hitRegistered = false;
    this.cooldown = 0;
    this.hitFlash = 0;
    this.animTick = 0;
    this.scarfWave = 0;
    this.glowTick = 0;
    this.groundY = 425;
    this.ghosts = [];
    this.ghostTimer = 0;
    this.hitReact = 0;      // frames of hurt animation (visual only)
    this.landSquash = 0;
    this.koTick = 0;
    this.opponent = null;   // set by game.js (used for Volt's dash)

    // Load sprite sheet if available for this fighter
    this.spriteImg = new Image();
    this.spriteLoaded = false;
    const sheets = (typeof GAME_CONFIG !== "undefined" && GAME_CONFIG.spriteSheets) || {};
    const norm = (this.name || "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    let key = sheets[norm] ? norm : null;
    if (!key) {
      for (const [frag, k] of [["mech", "mech_guru"], ["guru", "mech_guru"], ["shadow", "shadow"], ["agni", "agni"], ["volt", "volt"]]) {
        if (norm.includes(frag) && sheets[k]) { key = k; break; }
      }
    }
    this.sheetKey = key;
    this.anim = Object.assign({}, ANIM_DEFAULT, ANIM_PROFILES[key] || {});
    if (key) {
      this.spriteImg.onload = () => {
        this.spriteLoaded = true;
        for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) this.getGlowSprite({ row: r, col: c }, this.color, 12);
      };
      this.spriteImg.src = sheets[key];
    }
  }

  jump() {
    if (this.isGrounded) {
      this.vy = -14.5;
      this.isGrounded = false;
    }
  }

  attack(type) {
    if (this.cooldown > 0 || this.attackTimer > 0) return;
    if (type === "super" && this.shakti < 100) return;
    

    this.attackType = type;
    this.hitRegistered = false;
    if (type === "punch") { this.attackDuration = 22; this.attackTimer = 22; this.cooldown = 32; SFX.punch(); }
    if (type === "kick")  { this.attackDuration = 28; this.attackTimer = 28; this.cooldown = 44; SFX.kick(); }
    if (type === "super") { this.attackDuration = 42; this.attackTimer = 42; this.cooldown = 60; this.shakti = 0; SFX.super(); }
  }

  getHitbox() {
    if (this.attackTimer <= 0) return null;
    const progress = 1 - this.attackTimer / this.attackDuration;
    const startAt = this.attackType === "super" ? 0.5 : this.attackType === "kick" ? 0.3 : 0.25;
    if (progress < startAt) return null;   // wind-up: the fist/foot has not arrived yet
    const reach = this.attackType === "super" ? 145 : this.attackType === "kick" ? 76 : 58;
    const hx = this.facing === 1 ? this.x + this.w : this.x - reach;
    const hy = this.attackType === "kick" ? this.y + 52 : this.y + 22;
    return { x: hx, y: hy, w: reach, h: this.attackType === "super" ? 64 : 32 };
  }

  update(groundY, canvasW) {
    this.groundY = groundY;
    this.glowTick += 0.14;
    if (this.hitFlash === 6) this.hitReact = 16;
    this.vy += 0.72;
    this.x += this.vx;
    this.y += this.vy;

    // Volt's Super: dash toward the opponent during the blast phase
    if (this.anim.superStyle === "dash" && this.attackType === "super" && this.attackTimer > 0 && this.attackTimer <= 20) {
      const gap = this.opponent ? Math.abs((this.opponent.x + this.opponent.w / 2) - (this.x + this.w / 2)) : 999;
      if (gap > 64) this.x += this.facing * 8;
    }

    const wasGrounded = this.isGrounded;
    if (this.y + this.h >= groundY) {
      this.y = groundY - this.h;
      this.vy = 0;
      this.isGrounded = true;
      if (!wasGrounded) this.landSquash = 1;
    }

    this.x = Math.max(20, Math.min(canvasW - this.w - 20, this.x));
    this.animTick += this.vx !== 0 ? 0.28 : 0.08;
    this.scarfWave += 0.16;

    if (this.attackTimer > 0) this.attackTimer--;
    else this.attackType = null;
    if (this.cooldown > 0) this.cooldown--;
    if (this.hitFlash > 0) this.hitFlash--;
    if (this.hitReact > 0) this.hitReact--;
    if (this.landSquash > 0) this.landSquash = Math.max(0, this.landSquash - 0.12);
    if (this.hp <= 0) this.koTick++; else this.koTick = 0;

    // Afterimage trail: attacks, jumps and fast dashes leave glowing ghosts
    for (const g of this.ghosts) g.life--;
    this.ghosts = this.ghosts.filter(g => g.life > 0);
    this.ghostTimer++;
    const streaking = this.hp > 0 && (this.attackType || !this.isGrounded || Math.abs(this.vx) > 3);
    if (streaking && this.ghostTimer % 2 === 0) {
      this.ghosts.push({
        cx: this.x + this.w / 2,
        y: this.y,
        facing: this.facing,
        frame: this.spriteLoaded ? this.getSpriteFrame() : null,
        life: 7,
        max: 7
      });
      if (this.ghosts.length > 4) this.ghosts.shift();
    }
  }

  // Works out which two cells to blend, how much, and the body motion
  // (lean, lunge, squash) for the current state.
  getPose() {
    const A = this.anim;
    const bump = n => Math.sin(Math.max(0, Math.min(1, n)) * Math.PI);
    const lunge = (p, back, fwd) => {
      if (p < 0.25) return back * (p / 0.25);
      if (p < 0.5) return back + (fwd - back) * easeSmooth((p - 0.25) / 0.25);
      return fwd * (1 - easeSmooth((p - 0.5) / 0.5));
    };
    const atkProg = this.attackTimer > 0 ? 1 - this.attackTimer / this.attackDuration : 0;
    let s, ox = 0, oy = 0, rot = 0, sx = 1, sy = 1, slashAlpha = 0;

    const hurt = this.hitFlash > 0 || (!this.attackType && this.hitReact > 0);
    if (this.hp <= 0) {
      s = sampleSeq(A.ko, Math.min(1, this.koTick / 26));
    } else if (hurt) {
      const p = this.hitReact > 0 ? 1 - this.hitReact / 16 : 0;
      s = sampleSeq(A.hit, p);
      ox = -10 * (1 - p);
      rot = -0.1 * (1 - p);
    } else if (this.attackType === "super") {
      const chargeFrames = this.attackDuration - 20;
      if (this.attackTimer > 20) {
        const p = (this.attackDuration - this.attackTimer) / chargeFrames;
        s = sampleSeq(A.superCharge, p);
        ox = (Math.random() - 0.5) * 2.4;
        sy = 1 + Math.sin(this.glowTick * 3) * 0.015;
      } else {
        const p = (20 - this.attackTimer) / 20;
        s = sampleSeq(A.superBlast, p);
        if (A.superStyle === "dash") { ox = 6; rot = 0.12; }
        else { ox = -8 * bump(p); }
      }
    } else if (this.attackType === "kick") {
      s = sampleSeq(A.kick, atkProg);
      ox = lunge(atkProg, -6, 20);
      rot = 0.05 * bump(atkProg);
    } else if (this.attackType === "punch") {
      s = sampleSeq(A.punch, atkProg);
      ox = lunge(atkProg, -5, 14);
      rot = 0.05 * bump(atkProg);
      if (A.slash && atkProg > A.slash.from && atkProg < A.slash.to) {
        slashAlpha = bump((atkProg - A.slash.from) / (A.slash.to - A.slash.from));
      }
    } else if (this.isBlocking) {
      s = sampleSeq(A.block, 0);
      ox = -2;
    } else if (!this.isGrounded) {
      s = sampleSeq(A.air, 0);
      const stretch = this.vy < 0 ? Math.min(0.07, -this.vy * 0.005) : Math.min(0.06, this.vy * 0.004);
      sy = 1 + stretch;
      sx = 1 - stretch * 0.5;
    } else if (Math.abs(this.vx) > 0) {
      s = sampleLoop(A.run, this.animTick * 0.9);
      rot = 0.06 * Math.sign(this.vx * this.facing);
    } else {
      s = sampleLoop(A.idle, this.animTick * 0.45);
      const br = Math.sin(this.animTick) * 0.012;
      sy = 1 + br;
      sx = 1 - br * 0.5;
    }

    if (this.landSquash > 0) {
      sy *= 1 - 0.14 * this.landSquash;
      sx *= 1 + 0.1 * this.landSquash;
    }
    return { a: s.a, b: s.b, t: s.t, ox, oy, rot, sx, sy, slashAlpha };
  }

  // The single most-visible cell right now (used for ghosts and reflection)
  getSpriteFrame() {
    const pose = this.getPose();
    return cellFrame(pose.b && pose.t >= 0.5 ? pose.b : pose.a);
  }

  // Lean / lunge / squash, pivoting around the feet. Call after translate+flip.
  applyPose(ctx, pose) {
    ctx.translate(pose.ox, pose.oy);
    ctx.translate(0, 114);
    ctx.rotate(pose.rot);
    ctx.scale(pose.sx, pose.sy);
    ctx.translate(0, -114);
  }

  // Draws one sprite cell. ctx must already be translated/flipped to the fighter.
  // Glow is baked once per (frame, color, blur) into an offscreen canvas.
  // Re-drawing that is far cheaper than using shadowBlur on every frame.
  getGlowSprite(frame, color, blur) {
    this._glowCache = this._glowCache || {};
    const key = frame.row + "_" + frame.col + "_" + color + "_" + blur;
    let c = this._glowCache[key];
    if (c) return c;
    const pad = 48;
    c = document.createElement("canvas");
    c.width = 360 + pad * 2;
    c.height = 216 + pad * 2;
    const g = c.getContext("2d");
    g.shadowColor = color;
    g.shadowBlur = blur;
    g.drawImage(this.spriteImg, frame.col * 400, frame.row * 240, 400, 240, pad, pad, 360, 216);
    this._glowCache[key] = c;
    return c;
  }

  paintSprite(ctx, frame, glow) {
    const cellW = 400, cellH = 240;
    const drawW = 360, drawH = 216;
    if (glow && glow.blur > 0) {
      const pad = 48;
      const prev = ctx.globalAlpha;
      ctx.globalAlpha = prev * (glow.alpha === undefined ? 1 : glow.alpha);
      ctx.drawImage(this.getGlowSprite(frame, glow.color, glow.blur), -drawW / 2 + 32 - pad, 114 - drawH - pad);
      ctx.globalAlpha = prev;
    } else {
      ctx.drawImage(
        this.spriteImg,
        frame.col * cellW, frame.row * cellH, cellW, cellH,
        -drawW / 2 + 32, 114 - drawH, drawW, drawH
      );
    }
  }

  // Projectile cell for "wave" Supers (Agni, Shadow, Mech Guru)
  paintWave(ctx) {
    if (this.anim.superStyle !== "wave" || this.attackType !== "super" || this.attackTimer > 20) return;
    const waveX = 40 + (20 - this.attackTimer) * 7;
    ctx.drawImage(this.spriteImg, 2 * 400, 3 * 240, 400, 240, waveX - 110, 114 - 216, 360, 216);
  }

  // Draws the blended pose: cell A, then cell B faded in on top of it
  paintPose(ctx, pose, glow) {
    if (!pose.b || pose.t < 0.05) {
      this.paintSprite(ctx, cellFrame(pose.a), glow);
    } else if (pose.t > 0.95) {
      this.paintSprite(ctx, cellFrame(pose.b), glow);
    } else {
      this.paintSprite(ctx, cellFrame(pose.a), glow);
      const prev = ctx.globalAlpha;
      ctx.globalAlpha = prev * pose.t;
      this.paintSprite(ctx, cellFrame(pose.b), glow);
      ctx.globalAlpha = prev;
    }
    if (pose.slashAlpha > 0 && this.anim.slash) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha *= pose.slashAlpha;
      this.paintSprite(ctx, { row: this.anim.slash.row, col: this.anim.slash.col }, null);
      ctx.restore();
    }
  }

  // Dark contact shadow + glowing neon pool under the feet
  drawGroundFx(ctx, cx, glowColor) {
    const gy = this.groundY;
    const air = Math.max(0, gy - (this.y + this.h));
    const k = Math.max(0.3, 1 - air / 230);
    ctx.save();
    ctx.translate(cx, gy + 2);
    ctx.scale(1, 0.2);
    ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
    ctx.beginPath();
    ctx.arc(0, 0, 34 * k, 0, Math.PI * 2);
    ctx.fill();
    if (this.hp > 0) {
      ctx.strokeStyle = glowColor;
      ctx.beginPath();
      ctx.arc(0, 0, 44 * k, 0, Math.PI * 2);
      ctx.globalAlpha = 0.18 * k;
      ctx.lineWidth = 16;
      ctx.stroke();
      ctx.globalAlpha = 0.6 * k;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.globalAlpha = 0.14 * k;
      ctx.fillStyle = glowColor;
      ctx.fill();
    }
    ctx.restore();
  }

  drawLimb(ctx, x1, y1, x2, y2, width, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  draw(ctx) {
    ctx.save();

    const cx = this.x + this.w / 2;
    const isMoving = this.isGrounded && this.vx !== 0;
    const breathe = this.isGrounded && !isMoving ? Math.sin(this.animTick) * 2.5 : 0;
    const bounce = isMoving ? Math.abs(Math.sin(this.animTick)) * -4 : 0;
    const bodyY = this.y + breathe + bounce;
    const c = this.hitFlash > 0 ? "#ffffff" : this.color;
    const atkProg = this.attackTimer > 0 ? Math.sin((this.attackTimer / this.attackDuration) * Math.PI) : 0;

    const full = this.shakti >= 100 && this.hp > 0;
    const pulse = (Math.sin(this.glowTick) + 1) / 2;
    let glowColor = this.color, glowBlur = 12, glowAlpha = 1;
    if (this.hp <= 0) glowBlur = 0;
    else if (this.hitFlash > 0) { glowColor = "#ffffff"; glowBlur = 22; }
    else if (this.attackType === "super") { glowColor = "#ffd700"; glowBlur = 32; }
    else if (full) { glowColor = "#ffd700"; glowBlur = 22; glowAlpha = 0.65 + pulse * 0.35; }
    else if (this.attackType) { glowBlur = 20; }

    // Neon pool + shadow on the floor
    this.drawGroundFx(ctx, cx, full ? "#ffd700" : this.color);

    // Afterimages (additive glow ghosts)
    for (const g of this.ghosts) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = (g.life / g.max) * 0.32;
      ctx.translate(g.cx, g.y);
      ctx.scale(g.facing, 1);
      if (g.frame && this.spriteLoaded) {
        this.paintSprite(ctx, g.frame, null);
      } else {
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.roundRect(-20, 0, 40, 114, 14);
        ctx.fill();
      }
      ctx.restore();
    }

    const pose = this.spriteLoaded ? this.getPose() : null;

    // Wet-floor reflection (sprite fighters)
    if (this.spriteLoaded && this.hp > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, this.groundY, 2000, 200);
      ctx.clip();
      ctx.globalAlpha = 0.16;
      ctx.translate(0, this.groundY * 2);
      ctx.scale(1, -1);
      ctx.translate(cx, bodyY);
      ctx.scale(this.facing, 1);
      this.applyPose(ctx, pose);
      this.paintSprite(ctx, this.getSpriteFrame(), null);
      ctx.restore();
    }

    // Flip horizontally around fighter center based on facing
    ctx.translate(cx, bodyY);
    ctx.scale(this.facing, 1);

    // 1. Sprite-sheet renderer (when fighter has a sprite sheet)
    if (this.spriteLoaded) {
      ctx.save();
      this.applyPose(ctx, pose);
      this.paintPose(ctx, pose, { color: glowColor, blur: glowBlur, alpha: glowAlpha });
      ctx.restore();
      this.paintWave(ctx);   // projectile is not leaned/squashed with the body
      ctx.restore();
      return;
    }

    // 2. Fallback: Procedural Neon Fighter
    ctx.shadowColor = this.attackType === "super" ? "#ffd700" : c;
    ctx.shadowBlur = this.attackType === "super" ? 28 : 12;

    // Flowing Cyber-Scarf
    ctx.strokeStyle = c;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-6, 30);
    const tailX = -28 - Math.abs(this.vx) * 2.5;
    const waveY = 38 + Math.sin(this.scarfWave) * 7;
    ctx.quadraticCurveTo(-18, 28, tailX, waveY);
    ctx.stroke();

    // Legs
    const stride = isMoving ? Math.sin(this.animTick) * 14 : 0;
    const kickExt = this.attackType === "kick" ? atkProg * 46 : 0;
    this.drawLimb(ctx, -8, 76, -12 - stride, 110, 10, "#1e293b");
    if (this.attackType === "kick") {
      this.drawLimb(ctx, 8, 74, 24 + kickExt, 58 - atkProg * 14, 11, c);
    } else {
      this.drawLimb(ctx, 8, 76, 12 + stride, 110, 10, c);
    }

    // Torso
    ctx.fillStyle = "#0f172a";
    ctx.strokeStyle = c;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-18, 28, 36, 48, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(2, 46, 5, 0, Math.PI * 2);
    ctx.fill();

    // Head + Visor
    ctx.fillStyle = "#1e293b";
    ctx.beginPath();
    ctx.roundRect(-13, 0, 26, 26, 7);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = c;
    ctx.fillRect(0, 8, 13, 5);

    const lowerName = this.name.toLowerCase();
    if (lowerName.includes("agni")) {
      ctx.fillStyle = "#ff5722";
      ctx.fillRect(-14, 4, 28, 4);
    } else if (lowerName.includes("mech") || lowerName.includes("guru")) {
      ctx.fillStyle = "#ffd700";
      ctx.beginPath();
      ctx.moveTo(-10, 0); ctx.lineTo(-16, -12); ctx.lineTo(-4, 0);
      ctx.moveTo(4, 0); ctx.lineTo(14, -12); ctx.lineTo(12, 0);
      ctx.fill();
    } else if (lowerName.includes("shadow")) {
      ctx.fillStyle = "#a855f7";
      ctx.beginPath();
      ctx.moveTo(-14, 4); ctx.lineTo(-22, -6); ctx.lineTo(-4, 0);
      ctx.fill();
    } else {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.moveTo(-8, 0); ctx.lineTo(-12, -10); ctx.lineTo(-2, 0);
      ctx.moveTo(0, 0); ctx.lineTo(4, -12); ctx.lineTo(8, 0);
      ctx.fill();
    }

    // Front Arm
    if (this.isBlocking) {
      this.drawLimb(ctx, 10, 36, 18, 26, 9, "#38bdf8");
      ctx.strokeStyle = "rgba(56, 189, 248, 0.85)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(16, 48, 34, -0.9, 0.9);
      ctx.stroke();
    } else if (this.attackType === "punch") {
      const punchExt = atkProg * 40;
      this.drawLimb(ctx, 8, 38, 22 + punchExt, 36, 10, c);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(24 + punchExt, 36, 7, 0, Math.PI * 2);
      ctx.fill();
    } else if (this.attackType === "super") {
      this.drawLimb(ctx, 8, 38, 28, 38, 10, "#ffd700");
      const beamW = 30 + atkProg * 115;
      const grad = ctx.createLinearGradient(28, 0, 28 + beamW, 0);
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.4, "#ffd700");
      grad.addColorStop(1, "rgba(255, 215, 0, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(28, 18, beamW, 40, 16);
      ctx.fill();
    } else {
      const guardBob = Math.sin(this.animTick) * 3;
      this.drawLimb(ctx, 8, 38, 20, 48 + guardBob, 8, c);
    }

    ctx.restore();
  }
}