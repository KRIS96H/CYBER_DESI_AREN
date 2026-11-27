const canvas = document.getElementById("arenaCanvas");
const ctx = canvas.getContext("2d");
const GROUND_Y = 425;

const p1 = new Fighter({ x: 160, y: 200, config: GAME_CONFIG.p1, facing: 1 });
const p2 = new Fighter({ x: 740, y: 200, config: GAME_CONFIG.p2, facing: -1 });

p1.opponent = p2;
p2.opponent = p1;

let p1TrailHp = p1.maxHp;
let p2TrailHp = p2.maxHp;
let shakeTime = 0;
let shakeMag = 0;
let stageTick = 0;
let metroX = -260;

const bgImg = new Image();
let bgLoaded = false;
if (GAME_CONFIG.stageImages && GAME_CONFIG.stageImages[GAME_CONFIG.stage]) {
  bgImg.onload = () => { bgLoaded = true; };
  bgImg.src = GAME_CONFIG.stageImages[GAME_CONFIG.stage];
}

// Floating lanterns for Cyber Ghat fallback
const lanterns = Array.from({ length: 14 }, () => ({
  x: Math.random() * 960,
  y: 120 + Math.random() * 250,
  speed: 0.25 + Math.random() * 0.4,
  size: 4 + Math.random() * 4
}));

const keys = {};
let timeLeft = 60;
let roundNum = 1;
let p1Wins = 0;
let p2Wins = 0;
let paused = false;
let roundLocked = false;
let gameOver = false;
let bannerText = "";
let bannerTimer = 0;

const sparks = [];
const popups = [];
const rings = [];       // expanding shockwaves
const dust = [];        // landing / running puffs
const auraBits = [];    // golden Shakti particles
let flashAlpha = 0;
let flashColor = "#ffffff";
let hitStop = 0;        // frames of freeze on impact
let prevBannerTimer = 0;
let bannerMax = 1;
let koRound = false;
let countdown = 180;      // 3 seconds at 60fps, runs before every round
let lastCountSec = 0;
let fightFlash = 0;       // frames the "FIGHT!" text stays on screen
let audioCtx = null;
window.__gameAudioUnlocked = false;
window.addEventListener("keydown", () => {
  window.__gameAudioUnlocked = true;
  if (typeof BGM !== "undefined") BGM.start();
}, { once: true });

window.addEventListener("pointerdown", () => {
  window.__gameAudioUnlocked = true;
  if (typeof BGM !== "undefined") BGM.start();
}, { once: true });
let winnerName = "";
let winnerColor = "#ffd700";
let redirectLeft = 0;
let redirectCancelled = false;
let redirectTimerDone = false;
let saveDone = false;

const vignetteCanvas = document.createElement("canvas");
vignetteCanvas.width = 960; vignetteCanvas.height = 460;
(function () {
  const vg = vignetteCanvas.getContext("2d");
  const grad = vg.createRadialGradient(480, 230, 230, 480, 230, 640);
  grad.addColorStop(0, "rgba(0,0,0,0)");
  grad.addColorStop(1, "rgba(3,1,12,0.62)");
  vg.fillStyle = grad;
  vg.fillRect(0, 0, 960, 460);
})();

window.addEventListener("keydown", e => {
  if (e.code === "Escape" && !gameOver) {
    paused = !paused;
    document.getElementById("pauseMenu").classList.toggle("d-none", !paused);
    document.getElementById("pauseMenu").classList.toggle("d-flex", paused);
  }
  keys[e.code] = true;
});
window.addEventListener("keyup", e => { keys[e.code] = false; });

document.getElementById("resumeBtn").addEventListener("click", () => {
  paused = false;
  document.getElementById("pauseMenu").classList.add("d-none");
  document.getElementById("pauseMenu").classList.remove("d-flex");
});

function triggerShake(mag, time) {
  shakeMag = mag;
  shakeTime = time;
}

function spawnSparks(x, y, color, count = 10) {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const sp = 3 + Math.random() * 9;
    sparks.push({
      x, y,
      vx: Math.cos(ang) * sp,
      vy: Math.sin(ang) * sp - 1.5,
      life: 16 + Math.floor(Math.random() * 12),
      max: 28,
      len: 0.9 + Math.random() * 1.4,
      color
    });
  }
}

function spawnRing(x, y, color, maxR = 70, life = 18, width = 5) {
  rings.push({ x, y, color, r: 6, maxR, life, max: life, width });
}

function spawnDust(x, y, n = 6) {
  for (let i = 0; i < n; i++) {
    dust.push({
      x: x + (Math.random() - 0.5) * 22, y: y - 2,
      vx: (Math.random() - 0.5) * 3, vy: -Math.random() * 1.4,
      r: 3 + Math.random() * 4, life: 22, max: 22
    });
  }
}

function flash(color, a) {
  flashColor = color;
  flashAlpha = Math.max(flashAlpha, a);
}

function spawnPopup(x, y, text, color, size = 22) {
  popups.push({ x, y, text, color, size, life: 40, max: 40 });
}

function drawImageCover(ctx, img, x, y, w, h) {
  const imgRatio = img.width / img.height;
  const boxRatio = w / h;
  let sx = 0, sy = 0, sw = img.width, sh = img.height;

  if (imgRatio > boxRatio) {
    sw = img.height * boxRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / boxRatio;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function drawPerspectiveFloor(accent) {
  ctx.fillStyle = "#070812";
  ctx.fillRect(0, GROUND_Y, canvas.width, canvas.height - GROUND_Y);

  ctx.save();
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 1.5;

  const cx = canvas.width / 2;
  for (let i = -8; i <= 8; i++) {
    ctx.beginPath();
    ctx.moveTo(cx + i * 55, GROUND_Y);
    ctx.lineTo(cx + i * 130, canvas.height);
    ctx.stroke();
  }
  [434, 448].forEach(y => {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  });

  ctx.globalAlpha = 1;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 12;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, GROUND_Y);
  ctx.lineTo(canvas.width, GROUND_Y);
  ctx.stroke();
  ctx.restore();
}

function drawNeonSign(x, y, w, h, text, color) {
  ctx.save();
  const flicker = Math.sin(stageTick * 0.15 + x) > -0.85 ? 1 : 0.35;
  ctx.globalAlpha = flicker;
  ctx.fillStyle = "rgba(10, 12, 24, 0.85)";
  ctx.strokeStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 14;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.font = "bold 13px Bungee, Orbitron, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(text, x + w / 2, y + h / 2 + 5);
  ctx.restore();
}

function drawStage() {
  stageTick++;
  const stage = GAME_CONFIG.stage;
  const palettes = {
    chowk:         ["#0b0924", "#2e1065", "#00f0ff"],
    ghat:          ["#04131c", "#0f3d3e", "#f59e0b"],
    metro:         ["#0a0614", "#3b0764", "#ff2e93"],
    subway_temple: ["#090d16", "#1e293b", "#10b981"],
    cairo:         ["#1a0f05", "#451a03", "#fbbf24"]
  };
  const [top, mid, accent] = palettes[stage] || palettes.chowk;

  if (bgLoaded) {
    drawImageCover(ctx, bgImg, 0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "rgba(5, 8, 18, 0.22)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return;
  }

  // Fallback procedural neon stage
  const grad = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  grad.addColorStop(0, top);
  grad.addColorStop(1, mid);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, GROUND_Y);

  ctx.save();
  ctx.fillStyle = stage === "ghat" ? "rgba(245, 158, 11, 0.2)" : "rgba(255, 46, 147, 0.18)";
  ctx.beginPath();
  ctx.arc(480, 155, 78, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = "rgba(7, 10, 22, 0.72)";
  for (let i = 0; i < 12; i++) {
    const bh = 85 + ((i * 53) % 120);
    ctx.fillRect(i * 84, GROUND_Y - bh, 72, bh);
  }

  if (stage === "chowk") {
    drawNeonSign(90, 220, 130, 34, "CYBER CHAI", "#00f0ff");
    drawNeonSign(735, 200, 140, 34, "SHAKTI 24x7", "#ff2e93");
    ctx.strokeStyle = "rgba(255, 215, 0, 0.4)";
    ctx.beginPath();
    ctx.moveTo(0, 110);
    ctx.quadraticCurveTo(480, 155, 960, 110);
    ctx.stroke();
    for (let x = 40; x < 960; x += 65) {
      const ly = 110 + Math.sin((x / 960) * Math.PI) * 23;
      ctx.fillStyle = x % 130 === 40 ? "#ffd700" : "#00f0ff";
      ctx.beginPath();
      ctx.arc(x, ly, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (stage === "ghat") {
    lanterns.forEach(l => {
      l.y -= l.speed;
      if (l.y < 60) { l.y = GROUND_Y - 10; l.x = Math.random() * 960; }
      ctx.save();
      ctx.fillStyle = "#fbbf24";
      ctx.shadowColor = "#f59e0b";
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(l.x + Math.sin(stageTick * 0.03 + l.y * 0.05) * 6, l.y, l.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  } else if (stage === "metro") {
    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 210, canvas.width, 16);
    metroX += 3.2;
    if (metroX > canvas.width + 120) metroX = -280;
    ctx.save();
    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = "#ff2e93";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(metroX, 184, 240, 24, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#00f0ff";
    for (let wx = 14; wx < 220; wx += 28) {
      ctx.fillRect(metroX + wx, 190, 18, 9);
    }
    ctx.restore();
  }

  drawPerspectiveFloor(accent);
}

function hudPath(x, y, w, h, sk, dir) {
  ctx.beginPath();
  if (dir === 1) {
    ctx.moveTo(x + sk, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w - sk, y + h); ctx.lineTo(x, y + h);
  } else {
    ctx.moveTo(x, y); ctx.lineTo(x + w - sk, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x + sk, y + h);
  }
  ctx.closePath();
}

// Slanted health bar. dir 1 = fills from the left (P1), -1 = fills from the right (P2).
function drawHealthBar(x, y, w, h, hp, trailHp, maxHp, color, dir) {
  const sk = 14;
  const frac = Math.max(0, hp) / maxHp;
  const tfrac = Math.max(0, trailHp) / maxHp;
  const low = frac < 0.25 && frac > 0;
  ctx.save();
  hudPath(x, y, w, h, sk, dir);
  ctx.fillStyle = "rgba(10, 6, 30, 0.88)";
  ctx.fill();
  ctx.clip();

  const fillRect = (f) => dir === 1 ? [x, w * f] : [x + w - w * f, w * f];
  let [fx, fw] = fillRect(tfrac);
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.fillRect(fx, y, fw, h);

  [fx, fw] = fillRect(frac);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.25, color);
  g.addColorStop(1, color);
  ctx.fillStyle = g;
  ctx.fillRect(fx, y, fw, h);
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.fillRect(fx, y, fw, h * 0.4);

  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.lineWidth = 2;
  for (let i = 1; i < 10; i++) {
    const tx = x + (w * i) / 10;
    ctx.beginPath(); ctx.moveTo(tx, y); ctx.lineTo(tx, y + h); ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  hudPath(x, y, w, h, sk, dir);
  const blink = low && Math.floor(stageTick / 6) % 2 === 0;
  ctx.strokeStyle = blink ? "#ff2e53" : color;
  ctx.globalAlpha = 0.3;
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = blink ? "#ff2e53" : "#c8d3ff";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawShaktiBar(x, y, w, h, shakti, dir, label, alignRight) {
  const full = shakti >= 100;
  const pulse = (Math.sin(stageTick * 0.25) + 1) / 2;
  const sk = 8;
  ctx.save();
  hudPath(x, y, w, h, sk, dir);
  ctx.fillStyle = "rgba(10, 6, 30, 0.85)";
  ctx.fill();
  ctx.clip();
  const fw = w * (shakti / 100);
  const fx = dir === 1 ? x : x + w - fw;
  const g = ctx.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, "#ff8a00");
  g.addColorStop(1, "#ffe45c");
  ctx.fillStyle = full ? `rgba(255,255,255,${0.7 + pulse * 0.3})` : g;
  ctx.fillRect(fx, y, fw, h);
  ctx.restore();

  ctx.save();
  hudPath(x, y, w, h, sk, dir);
  if (full) {
    ctx.strokeStyle = "#ffd700";
    ctx.globalAlpha = 0.25 + pulse * 0.3;
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = full ? "#ffffff" : "#ffd700";
  ctx.lineWidth = full ? 2.5 : 1.5;
  ctx.stroke();
  ctx.restore();

  if (full) {
    ctx.save();
    ctx.fillStyle = "#ffd700";
    ctx.font = "13px Bungee, Orbitron, sans-serif";
    ctx.textAlign = alignRight ? "right" : "left";
    ctx.globalAlpha = 0.65 + pulse * 0.35;
    ctx.fillText(label, alignRight ? x + w : x, y + h + 20);
    ctx.restore();
  }
}

function drawHUD() {
  p1TrailHp += (p1.hp - p1TrailHp) * 0.08;
  p2TrailHp += (p2.hp - p2TrailHp) * 0.08;

  drawHealthBar(30, 18, 360, 24, p1.hp, p1TrailHp, p1.maxHp, p1.color, 1);
  drawHealthBar(570, 18, 360, 24, p2.hp, p2TrailHp, p2.maxHp, p2.color, -1);
  drawShaktiBar(30, 48, 220, 10, p1.shakti, 1, "SHAKTI FULL! PRESS H", false);
  drawShaktiBar(710, 48, 220, 10, p2.shakti, -1,
    GAME_CONFIG.mode === "2p" ? "SHAKTI FULL! PRESS L" : "SHAKTI FULL!", true);
}

function drawSuperBackdrop(att) {
  const prog = 1 - att.attackTimer / att.attackDuration;
  const k = Math.min(1, att.attackTimer < 8 ? att.attackTimer / 8 : prog * 8);
  const cx = att.x + att.w / 2, cy = att.y + 55;
  ctx.save();
  ctx.globalAlpha = 0.6 * k;
  ctx.fillStyle = "#05020f";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const glow = ctx.createRadialGradient(cx, cy, 10, cx, cy, 260);
  glow.addColorStop(0, "rgba(255, 215, 0, 0.55)");
  glow.addColorStop(1, "rgba(255, 215, 0, 0)");
  ctx.globalAlpha = k;
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = 0.5 * k;
  ctx.strokeStyle = "#ffd36b";
  ctx.lineWidth = 2;
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2 + stageTick * 0.015;
    const r1 = 80 + ((i * 37 + stageTick * 16) % 70);
    const r2 = r1 + 150 + (i % 3) * 70;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
    ctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawEffects() {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";

  // Shockwave rings
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i];
    const t = 1 - r.life / r.max;
    const rad = r.r + (r.maxR - r.r) * (1 - Math.pow(1 - t, 3));
    ctx.globalAlpha = 1 - t;
    ctx.strokeStyle = r.color;
    ctx.beginPath();
    ctx.ellipse(r.x, r.y, rad, rad * 0.8, 0, 0, Math.PI * 2);
    ctx.lineWidth = (r.width * (1 - t) + 1) * 2.6;
    ctx.globalAlpha = (1 - t) * 0.3;
    ctx.stroke();
    ctx.lineWidth = r.width * (1 - t) + 1;
    ctx.globalAlpha = 1 - t;
    ctx.stroke();
    if (--r.life <= 0) rings.splice(i, 1);
  }

  // Streak sparks
  ctx.lineCap = "round";
  for (let i = sparks.length - 1; i >= 0; i--) {
    const sp = sparks[i];
    ctx.globalAlpha = Math.min(1, sp.life / 14);
    ctx.strokeStyle = sp.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(sp.x, sp.y);
    ctx.lineTo(sp.x - sp.vx * sp.len, sp.y - sp.vy * sp.len);
    ctx.stroke();
    sp.x += sp.vx; sp.y += sp.vy;
    sp.vy += 0.25; sp.vx *= 0.95;
    if (--sp.life <= 0) sparks.splice(i, 1);
  }

  // Golden Shakti particles
  for (let i = auraBits.length - 1; i >= 0; i--) {
    const p = auraBits[i];
    ctx.globalAlpha = p.life / p.max;
    ctx.fillStyle = "#ffd700";
    ctx.fillRect(p.x, p.y, 3, 3);
    p.x += p.vx; p.y += p.vy;
    if (--p.life <= 0) auraBits.splice(i, 1);
  }
  ctx.restore();

  // Dust puffs
  for (let i = dust.length - 1; i >= 0; i--) {
    const d = dust[i];
    ctx.fillStyle = `rgba(190, 175, 255, ${0.35 * (d.life / d.max)})`;
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r * (1.6 - d.life / d.max * 0.6), 0, Math.PI * 2);
    ctx.fill();
    d.x += d.vx; d.y += d.vy;
    if (--d.life <= 0) dust.splice(i, 1);
  }

  // Damage popups (outlined, with a pop-in)
  ctx.textAlign = "center";
  ctx.lineJoin = "round";
  for (let i = popups.length - 1; i >= 0; i--) {
    const p = popups[i];
    const t = 1 - p.life / p.max;
    const size = p.size * (1 + Math.max(0, 0.5 - t * 3));
    ctx.globalAlpha = Math.min(1, p.life / 12);
    ctx.font = `${size}px Bungee, Orbitron, sans-serif`;
    ctx.lineWidth = 5;
    ctx.strokeStyle = "#07041a";
    ctx.strokeText(p.text, p.x, p.y);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, p.x, p.y);
    p.y -= 1.2; p.life--;
    if (p.life <= 0) popups.splice(i, 1);
  }
  ctx.globalAlpha = 1;

  // Announcer banner
  if (bannerTimer > prevBannerTimer) bannerMax = bannerTimer;
  prevBannerTimer = bannerTimer;
  if (bannerTimer > 0) {
    const t = 1 - bannerTimer / bannerMax;
    const inP = Math.min(1, t * 6);
    const outP = Math.min(1, bannerTimer / 12);
    const a = Math.min(inP, outP);
    const ease = 1 - Math.pow(1 - inP, 3);
    const W = canvas.width;

    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(W / 2, 215);
    ctx.save();
    ctx.scale(1, ease);
    const bg = ctx.createLinearGradient(-W / 2, 0, W / 2, 0);
    bg.addColorStop(0, "rgba(7,4,26,0)");
    bg.addColorStop(0.2, "rgba(7,4,26,0.9)");
    bg.addColorStop(0.8, "rgba(7,4,26,0.9)");
    bg.addColorStop(1, "rgba(7,4,26,0)");
    ctx.fillStyle = bg;
    ctx.fillRect(-W / 2, -38, W, 76);
    ctx.fillStyle = "#19f3ff";
    ctx.fillRect(-W / 3, -38, W * 2 / 3, 2);
    ctx.fillStyle = "#ff2e93";
    ctx.fillRect(-W / 3, 36, W * 2 / 3, 2);
    ctx.restore();

    const pop = 1 + (1 - inP) * 0.7;
    ctx.scale(pop, pop);
    ctx.transform(1, 0, -0.12, 1, 0, 0);
    ctx.font = "30px Bungee, Orbitron, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = "rgba(255,46,147,0.9)";
    ctx.fillText(bannerText, -3, 2);
    ctx.fillStyle = "rgba(25,243,255,0.9)";
    ctx.fillText(bannerText, 3, -1);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#fff4c2";
    ctx.fillText(bannerText, 0, 0);
    ctx.restore();
    bannerTimer--;
  }

  drawCountdown();
  if (gameOver && winnerName) drawWinnerOverlay();

  // Full-screen flash
  if (flashAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = flashAlpha;
    ctx.fillStyle = flashColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    flashAlpha *= 0.82;
  } else {
    flashAlpha = 0;
  }
}

// Dust, landings, Super start/release effects, Shakti aura particles
function fighterFx(p, wasGrounded) {
  const fx = p.x + p.w / 2, fy = p.y + p.h;
  if (p.isGrounded && !wasGrounded) {
    spawnDust(fx, fy, 10);
    spawnRing(fx, fy, "rgba(190,175,255,1)", 46, 12, 3);
  } else if (!p.isGrounded && wasGrounded) {
    spawnDust(fx, fy, 5);
  } else if (p.isGrounded && Math.abs(p.vx) > 0 && stageTick % 5 === 0) {
    spawnDust(fx - p.facing * 14, fy, 2);
  }

  if (p.shakti >= 100 && p.hp > 0 && stageTick % 3 === 0) {
    auraBits.push({
      x: fx + (Math.random() - 0.5) * 50, y: fy - Math.random() * 40,
      vx: (Math.random() - 0.5) * 0.6, vy: -1.2 - Math.random() * 1.4,
      life: 34, max: 34
    });
  }

  if (p.attackType === "super") {
    if (!p._superFx) {
      p._superFx = true;
      flash("#ffd700", 0.4);
      triggerShake(6, 10);
      spawnRing(fx, p.y + 60, "#ffd700", 120, 24, 7);
      spawnRing(fx, p.y + 60, "#ffffff", 80, 18, 4);
    }
    if (p.attackTimer === 20) {
      flash("#ffffff", 0.6);
      triggerShake(9, 12);
      spawnRing(fx + p.facing * 60, p.y + 55, "#ffd700", 160, 22, 8);
    }
  } else {
    p._superFx = false;
  }
}


function beep(freq, dur = 0.12) {
  if (!window.__gameAudioUnlocked) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const o = audioCtx.createOscillator(), gn = audioCtx.createGain();
    o.type = "square";
    o.frequency.value = freq;
    gn.gain.setValueAtTime(0.06, audioCtx.currentTime);
    gn.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
    o.connect(gn); gn.connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + dur);
  } catch (e) { /* audio not available yet */ }
}

function startCountdown() {
  countdown = 180;
  lastCountSec = 0;
  fightFlash = 0;
}

// Fighters settle and face each other, but nobody can act and the clock is paused.
function tickCountdown() {
  p1.vx = 0; p2.vx = 0;
  p1.isBlocking = false; p2.isBlocking = false;
  p1.facing = p1.x <= p2.x ? 1 : -1;
  p2.facing = p2.x >= p1.x ? -1 : 1;
  const g1 = p1.isGrounded, g2 = p2.isGrounded;
  p1.update(GROUND_Y, canvas.width);
  p2.update(GROUND_Y, canvas.width);
  fighterFx(p1, g1);
  fighterFx(p2, g2);

  countdown--;
  const sec = Math.ceil(countdown / 60);
  if (countdown > 0 && sec !== lastCountSec) {
    lastCountSec = sec;
    beep(520);
    spawnRing(canvas.width / 2, 215, ["", "#ff2e93", "#ffd700", "#19f3ff"][sec], 150, 22, 6);
  }
  if (countdown <= 0) {
    countdown = 0;
    fightFlash = 55;
    beep(880, 0.35);
    flash("#ffffff", 0.45);
    triggerShake(5, 8);
    spawnRing(canvas.width / 2, 215, "#ffd700", 260, 26, 9);
  }
}

function drawCountdown() {
  const W = canvas.width;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";

  if (countdown > 0) {
    const sec = Math.ceil(countdown / 60);
    const t = 1 - (countdown % 60 === 0 ? 60 : countdown % 60) / 60; // 0 -> 1 within each second
    const scale = 2.3 - 1.3 * (1 - Math.pow(1 - Math.min(1, t * 3), 3));
    const alpha = Math.min(1, (1 - t) * 2.2);
    const color = ["", "#ff2e93", "#ffd700", "#19f3ff"][sec];

    ctx.fillStyle = "rgba(5, 2, 15, 0.38)";
    ctx.fillRect(0, 0, W, canvas.height);

    ctx.font = "22px Bungee, Orbitron, sans-serif";
    ctx.fillStyle = "#c8d3ff";
    ctx.fillText(`ROUND ${roundNum}`, W / 2, 128);

    ctx.translate(W / 2, 220);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;
    ctx.font = "120px Bungee, Orbitron, sans-serif";
    ctx.lineWidth = 12;
    ctx.strokeStyle = "#07041a";
    ctx.strokeText(sec, 0, 0);
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = "rgba(255,46,147,0.7)";
    ctx.fillText(sec, -4, 2);
    ctx.fillStyle = "rgba(25,243,255,0.7)";
    ctx.fillText(sec, 4, -2);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = color;
    ctx.fillText(sec, 0, 0);
  } else if (fightFlash > 0) {
    const t = 1 - fightFlash / 55;
    const scale = 1 + Math.max(0, 0.9 - t * 4);
    ctx.translate(W / 2, 220);
    ctx.scale(scale, scale);
    ctx.globalAlpha = Math.min(1, fightFlash / 14);
    ctx.font = "92px Bungee, Orbitron, sans-serif";
    ctx.lineWidth = 12;
    ctx.strokeStyle = "#07041a";
    ctx.strokeText("FIGHT!", 0, 0);
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = "rgba(255,46,147,0.7)";
    ctx.fillText("FIGHT!", -4, 2);
    ctx.fillStyle = "rgba(25,243,255,0.7)";
    ctx.fillText("FIGHT!", 4, -2);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#fff4c2";
    ctx.fillText("FIGHT!", 0, 0);
    fightFlash--;
  }
  ctx.restore();
}

function handleControls() {
  p1.vx = 0;
  p1.isBlocking = !!keys["KeyS"];
  if (!p1.isBlocking) {
    if (keys["KeyA"]) p1.vx = -p1.speed * 0.65;
    if (keys["KeyD"]) p1.vx = p1.speed * 0.65;
  }
  if (keys["KeyW"]) p1.jump();
  if (keys["KeyF"]) p1.attack("punch");
  if (keys["KeyG"]) p1.attack("kick");
  if (keys["KeyH"] && p1.shakti >= 100) {
    p1.attack("super");
    bannerText = `${p1.superName.toUpperCase()}!`;
    bannerTimer = 50;
  }

  if (GAME_CONFIG.mode === "2p") {
    p2.vx = 0;
    p2.isBlocking = !!keys["ArrowDown"];
    if (!p2.isBlocking) {
      if (keys["ArrowLeft"])  p2.vx = -p2.speed * 0.65;
      if (keys["ArrowRight"]) p2.vx = p2.speed * 0.65;
    }
    if (keys["ArrowUp"]) p2.jump();
    if (keys["KeyJ"]) p2.attack("punch");
    if (keys["KeyK"]) p2.attack("kick");
    if (keys["KeyL"] && p2.shakti >= 100) {
      p2.attack("super");
      bannerText = `${p2.superName.toUpperCase()}!`;
      bannerTimer = 50;
    }
  } else {
    const prevShakti = p2.shakti;
    updateAI(p2, p1, GAME_CONFIG.difficulty);
    if (prevShakti === 100 && p2.shakti === 0) {
      bannerText = `${p2.superName.toUpperCase()}!`;
      bannerTimer = 50;
    }
  }
}

function checkHit(attacker, defender) {
  const hb = attacker.getHitbox();
  if (!hb || attacker.hitRegistered) return;
  const overlap = hb.x < defender.x + defender.w && hb.x + hb.w > defender.x &&
                  hb.y < defender.y + defender.h && hb.y + hb.h > defender.y;
  if (overlap) {
    attacker.hitRegistered = true;
    let dmg = Math.max(3, Math.round(attacker.atk * 0.45));
    if (attacker.attackType === "kick") dmg = Math.max(5, Math.round(attacker.atk * 0.7));
    if (attacker.attackType === "super") dmg = Math.max(14, Math.round(attacker.atk * 1.6));

    const isP1Attacker = attacker === p1;
    const hitColor = isP1Attacker ? "#00f0ff" : "#ff2e53";
    const blockColor = isP1Attacker ? "#fca5a5" : "#7dd3fc";

    if (defender.isBlocking) {
      dmg = Math.max(1, Math.round(dmg * 0.25));
      SFX.block();
      spawnPopup(defender.x + 26, defender.y - 10, `BLOCKED -${dmg}`, blockColor, 18);
      spawnRing(defender.x + 26 + attacker.facing * -14, defender.y + 40, blockColor, 40, 12, 4);
      hitStop = 1;
    } else {
      const big = attacker.attackType === "super";
      const kick = attacker.attackType === "kick";
      const label = big ? `SUPER -${dmg}` : `-${dmg}`;
      spawnPopup(defender.x + 26, defender.y - 10, label, hitColor, big ? 34 : kick ? 26 : 22);
      spawnRing(defender.x + 26, defender.y + 45, big ? "#ffd700" : hitColor, big ? 120 : kick ? 70 : 50, 16, big ? 8 : 5);
      hitStop = big ? 4 : kick ? 2 : 1;
      if (big) { triggerShake(9, 14); flash("#ffffff", 0.35); }
      else if (kick) triggerShake(4, 7);
    }

    const push = attacker.attackType === "super" ? 36 : attacker.attackType === "kick" ? 22 : 12;
    defender.x += attacker.facing * (defender.isBlocking ? push * 0.4 : push);

    defender.hp = Math.max(0, defender.hp - dmg);
    defender.hitFlash = 6;
    spawnSparks(defender.x + 26, defender.y + 45, attacker.attackType === "super" ? "#ffd700" : hitColor, 14);
    attacker.shakti = Math.min(100, attacker.shakti + 12);
    defender.shakti = Math.min(100, defender.shakti + 6);
  }
}

function updateRoundDots() {
  document.getElementById("p1Rounds").textContent = "●".repeat(p1Wins) + "○".repeat(2 - p1Wins);
  document.getElementById("p2Rounds").textContent = "●".repeat(p2Wins) + "○".repeat(2 - p2Wins);
}

function handleRoundEnd(roundWinner) {
  if (roundLocked || gameOver) return;
  roundLocked = true;

  koRound = roundWinner !== "DRAW" && (p1.hp <= 0 || p2.hp <= 0);
  if (koRound) {
    const loser = p1.hp <= 0 ? p1 : p2;
    flash("#ffffff", 0.8);
    triggerShake(12, 22);
    spawnRing(loser.x + 26, loser.y + 60, "#ff2e93", 190, 28, 10);
    spawnRing(loser.x + 26, loser.y + 60, "#19f3ff", 130, 22, 6);
    spawnSparks(loser.x + 26, loser.y + 55, "#ffd700", 40);
  }

  if (roundWinner === "P1") p1Wins++;
  else if (roundWinner === "P2") p2Wins++;
  updateRoundDots();

  if (p1Wins >= 2 || p2Wins >= 2) {
    endGame(p1Wins >= 2 ? "P1" : "P2");
    return;
  }

  bannerText = roundWinner === "DRAW" ? "ROUND DRAW!" : `${koRound ? "K.O.! " : ""}${roundWinner === "P1" ? p1.name : p2.name} TAKES THE ROUND!`;
  bannerTimer = 100;

  setTimeout(() => {
    roundNum++;
    document.getElementById("roundLabel").textContent = `ROUND ${roundNum}`;
    p1.hp = p1.maxHp; p2.hp = p2.maxHp;
    p1TrailHp = p1.maxHp; p2TrailHp = p2.maxHp;
    p1.x = 160; p2.x = 740;
    p1.vx = 0; p2.vx = 0;
    timeLeft = 60;
    document.getElementById("timer").textContent = timeLeft;
    startCountdown();
    roundLocked = false;
  }, 1800);
}

function endGame(winner) {
  if (gameOver) return;
  gameOver = true;
  if (typeof BGM !== "undefined") BGM.stop();
  const playerWon = winner === "P1";
  const score = playerWon ? Math.round(p1.hp * 10 + timeLeft * 5 + p1Wins * 200) : 0;

  winnerName = (playerWon ? p1.name : p2.name).toUpperCase();
  winnerColor = playerWon ? p1.color : p2.color;
  document.getElementById("winnerText").textContent = `${playerWon ? p1.name : p2.name} WINS THE MATCH!`;
  document.getElementById("resultBanner").classList.remove("d-none");
  fightFlash = 0;
  countdown = 0;
  flash("#ffffff", 0.6);
  triggerShake(10, 18);
  beep(660, 0.25);
  startRedirect();

  fetch(GAME_CONFIG.saveUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRFToken": GAME_CONFIG.csrfToken },
    body: JSON.stringify({
      p1_id: p1.id, p2_id: p2.id,
      result: playerWon ? "WIN" : "LOSS",
      score: score
    })
  })
  .then(r => r.json())
  .then(data => {
    if (data.unlocked) {
      document.getElementById("unlockText").textContent = `Boss Unlocked: ${data.unlocked} is now playable!`;
    }
  })
  .catch(() => {})
  .finally(() => { saveDone = true; maybeRedirect(); });

  // Never wait forever on a slow save
  setTimeout(() => { saveDone = true; maybeRedirect(); }, 8000);
}

// After the winner is shown, go to the leaderboard in 5 seconds
// (but only once the match result has been saved, so it shows up there).
function startRedirect() {
  redirectLeft = 5;
  redirectCancelled = false;
  redirectTimerDone = false;
  updateRedirectText();
  const iv = setInterval(() => {
    if (redirectCancelled) { clearInterval(iv); return; }
    redirectLeft--;
    updateRedirectText();
    if (redirectLeft <= 0) {
      clearInterval(iv);
      redirectTimerDone = true;
      maybeRedirect();
    }
  }, 1000);
  const cancelBtn = document.getElementById("cancelRedirect");
  if (cancelBtn) {
    cancelBtn.onclick = () => {
      redirectCancelled = true;
      document.getElementById("redirectText").textContent = "";
      cancelBtn.classList.add("d-none");
    };
  }
}

function updateRedirectText() {
  const el = document.getElementById("redirectText");
  if (el && !redirectCancelled) {
    el.textContent = redirectLeft > 0
      ? `Taking you to the leaderboard in ${redirectLeft}…`
      : "Opening the leaderboard…";
  }
}

function maybeRedirect() {
  if (!redirectCancelled && redirectTimerDone && saveDone) {
    window.location.href = GAME_CONFIG.leaderboardUrl;
  }
}

function drawWinnerOverlay() {
  const W = canvas.width;
  if (stageTick % 16 === 0) {
    spawnSparks(80 + Math.random() * (W - 160), 90 + Math.random() * 160, Math.random() < 0.5 ? winnerColor : "#ffd700", 16);
  }
  ctx.save();
  ctx.fillStyle = "rgba(5, 2, 15, 0.55)";
  ctx.fillRect(0, 0, W, canvas.height);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";

  ctx.font = "26px Bungee, Orbitron, sans-serif";
  ctx.fillStyle = "#ffd700";
  ctx.fillText("WINNER", W / 2, 120);

  let size = 78;
  ctx.font = `${size}px Bungee, Orbitron, sans-serif`;
  while (ctx.measureText(winnerName).width > W - 120 && size > 28) {
    size -= 4;
    ctx.font = `${size}px Bungee, Orbitron, sans-serif`;
  }
  const pulse = 1 + Math.sin(stageTick * 0.08) * 0.03;
  ctx.translate(W / 2, 205);
  ctx.scale(pulse, pulse);
  ctx.lineWidth = 12;
  ctx.strokeStyle = "#07041a";
  ctx.strokeText(winnerName, 0, 0);
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = "rgba(255,46,147,0.7)";
  ctx.fillText(winnerName, -4, 2);
  ctx.fillStyle = "rgba(25,243,255,0.7)";
  ctx.fillText(winnerName, 4, -2);
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "#fff4c2";
  ctx.fillText(winnerName, 0, 0);
  ctx.restore();

  if (!redirectCancelled) {
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "18px Bungee, Orbitron, sans-serif";
    ctx.fillStyle = "#c8d3ff";
    ctx.fillText(redirectLeft > 0 ? `LEADERBOARD IN ${redirectLeft}` : "OPENING LEADERBOARD…", W / 2, 290);
    ctx.restore();
  }
}

setInterval(() => {
  if (gameOver || paused || roundLocked || countdown > 0) return;
  timeLeft--;
  document.getElementById("timer").textContent = timeLeft;
  if (timeLeft <= 0) {
    if (p1.hp > p2.hp) handleRoundEnd("P1");
    else if (p2.hp > p1.hp) handleRoundEnd("P2");
    else handleRoundEnd("DRAW");
  }
}, 1000);

let lastFrameTime = 0;
const FRAME_INTERVAL = 1000 / 60;

function loop(timestamp = 0) {
  requestAnimationFrame(loop);
  if (timestamp - lastFrameTime < FRAME_INTERVAL) return;
  lastFrameTime = timestamp;

  ctx.save();
  if (shakeTime > 0) {
    ctx.translate((Math.random() - 0.5) * shakeMag, (Math.random() - 0.5) * shakeMag);
    shakeTime--;
  }

  drawStage();
  if (!gameOver && !paused && !roundLocked) {
    if (hitStop > 0) {
      hitStop--; // impact freeze
    } else if (countdown > 0) {
      tickCountdown();
    } else {
      handleControls();
      p1.facing = p1.x <= p2.x ? 1 : -1;
      p2.facing = p2.x >= p1.x ? -1 : 1;
      const g1 = p1.isGrounded, g2 = p2.isGrounded;
      p1.update(GROUND_Y, canvas.width);
      p2.update(GROUND_Y, canvas.width);
      fighterFx(p1, g1);
      fighterFx(p2, g2);
      checkHit(p1, p2);
      checkHit(p2, p1);
      if (p2.hp <= 0) handleRoundEnd("P1");
      else if (p1.hp <= 0) handleRoundEnd("P2");
    }
  }
  const superUser = p1.attackType === "super" ? p1 : p2.attackType === "super" ? p2 : null;
  if (superUser) drawSuperBackdrop(superUser);
  p1.draw(ctx);
  p2.draw(ctx);
  ctx.drawImage(vignetteCanvas, 0, 0);
  drawHUD();
  drawEffects();

  ctx.restore();
}
requestAnimationFrame(loop);