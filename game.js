// ─── Config ───────────────────────────────────────────────────────────────────

const W = 800, H = 520;

const game = new Phaser.Game({
  type: Phaser.AUTO,
  width: W,
  height: H,
  backgroundColor: '#08080f',
  parent: 'game-container',
  scene: { create, update },
});

// ─── Monitor messages ─────────────────────────────────────────────────────────

const MONITOR_MSGS = [
  "you're doing\ngreat.",
  "go touch\nsome grass.",
  "it gets\nbetter.",
  "you matter more\nthan you know.",
  "take a deep\nbreath.",
  "stay hydrated\nseriously tho",
  "close this tab.\ngo for a walk.",
  "this too\nshall pass.",
  "you are loved\n(probably).",
  "skill issue\nngl tbh",
  "have you tried\nturning it\noff and on?",
  "call someone\nyou trust.",
  "one day at\na time.",
  "your brain is\nlying to you.\nit does that.",
  "rest is not\ngiving up.",
  "small steps\nstill count.",
];

// ─── Constants ────────────────────────────────────────────────────────────────

const RAISE_SPEED     = 1.3;
const LOWER_SPEED     = 2.2;
const BASE_FREQ       = 1.4;
const PANIC_FREQ      = 5.2;
const WOBBLE_AMP      = 40;
const HIT_WINDOW      = 0.28;
const PERFECT_WINDOW  = 0.09;
const DISSOC_PER_SHOT = 0.38;
const DISSOC_DECAY    = 0.20;

// Relief mode
const CHARGE_SPEED       = 0.65;
const RELIEF_SWAY_FREQ   = 0.75;  // Hz — one full swing every ~1.3s (was 0.35)
const RELIEF_SWAY_AMP    = 0.55;  // normalized → ±22px at temple (was 0.30)
const RELIEF_MISS_CHANCE = 0.08;  // 8% random miss for drama

// Boss mode
const BOSS_MAX_HP       = 5;
const BOSS_PHASE_PERIODS = [2.6, 1.9, 1.15]; // cycle seconds per phase
const BOSS_PHASE_DUTIES  = [0.38, 0.48, 0.54]; // fraction of cycle shielded

// ─── Game mode ────────────────────────────────────────────────────────────────

let gameMode = 'relief'; // 'relief' | 'music' | 'boss'

// ─── Kill / combo ─────────────────────────────────────────────────────────────

let killCount    = 0;
let comboCount   = 0;
let lastKillTime = 0;
const COMBO_WINDOW = 3000;

// ─── Runtime state ────────────────────────────────────────────────────────────

let dissociation    = 0;
let wobbleAngle     = 0;
let reliefSwayAngle = 0;
let raiseHeld       = false;
let lowerHeld       = false;
let lastPtrDown     = 0;
let missTrails      = [];
let bloodSpots      = [];
let bulletStartX    = 0, bulletStartY = 0;
let bulletEndX      = 0, bulletEndY   = 0;
let lastHintState   = '';

// Boss state
let bossHP        = BOSS_MAX_HP;
let bossPhase     = 1;
let bossDefeated  = false;
let shieldCycleT  = 0;
let shieldActive  = false;
let armorStates   = [];   // 'intact'|'cracking'|'gone'
let crackLines    = [];   // stored crack geometry per segment

// ─── Animatable values ────────────────────────────────────────────────────────

const a = {
  bob:        0,
  gunHeight:  0,
  wobble:     0,
  tremor:     0,
  headTilt:   0,
  slump:      0,
  flash:      0,
  blood:      0,
  headPulse:  1,
  headFlyX:   0,
  headFlyY:   0,
  headFlyRot: 0,
  headGone:   0,
  bulletT:    0,
  chargeLevel: 0,
  shotCharge:  0,
  tauntArm:    0,   // boss taunt (0→1→0)
  deflect:     0,   // boss shield deflect flash
  shootRecoil: 0,   // recoil kick on fire (relief mode)
  deathStyle:  0,   // 0=slump 1=snapback 2=collapse 3=blowout
  headJolt:    0,   // lateral snap on bullet impact
};

// ─── Scene objects ────────────────────────────────────────────────────────────

let gfx, sc;
let comboBig, comboSub, feedbackText, modeText;
let bossHPText, winText;
let comboFadeTimer = null;
let feedbackTimer  = null;
let gameState = 'idle';
let typingTween;
let blinkOn = false;
let monitorMsgIdx, monitorTextObj;

// ─── Layout ───────────────────────────────────────────────────────────────────

const SX      = 430;
const HEAD_R  = 22;
const HEAD_Y  = 185;
const SH_Y    = HEAD_Y + HEAD_R + 15;
const HIP_Y   = SH_Y  + 80;
const KNEE_Y  = HIP_Y + 55;
const DESK_Y  = 358;
const FLOOR_Y = 478;
const MON_X   = 125, MON_Y = DESK_Y - 155, MON_W = 195, MON_H = 143;
const MON_CX  = MON_X + MON_W / 2;
const MON_CY  = MON_Y + MON_H / 2 + 4;

// ─── Create ───────────────────────────────────────────────────────────────────

function create() {
  sc  = this;
  gfx = this.add.graphics();

  comboBig = this.add.text(625, 175, '', {
    fontFamily: '"Courier New", monospace',
    fontSize: '56px', fontStyle: 'bold',
    color: '#ffdd00', stroke: '#000000', strokeThickness: 6,
    shadow: { blur: 18, color: '#ff4400', fill: true },
  }).setOrigin(0.5).setAlpha(0).setScale(0);

  comboSub = this.add.text(625, 238, '', {
    fontFamily: '"Courier New", monospace',
    fontSize: '12px', color: '#cccccc',
    stroke: '#000000', strokeThickness: 3, align: 'center',
  }).setOrigin(0.5).setAlpha(0);

  feedbackText = this.add.text(SX + 80, HEAD_Y - 55, '', {
    fontFamily: '"Courier New", monospace',
    fontSize: '22px', fontStyle: 'bold',
    color: '#ffffff', stroke: '#000000', strokeThickness: 4,
  }).setOrigin(0, 0.5).setAlpha(0);

  monitorMsgIdx  = Phaser.Math.Between(0, MONITOR_MSGS.length - 1);
  monitorTextObj = this.add.text(MON_CX, MON_CY, MONITOR_MSGS[monitorMsgIdx], {
    fontFamily: '"Courier New", monospace',
    fontSize: '14px', color: '#33ff77',
    align: 'center', lineSpacing: 5,
    wordWrap: { width: MON_W - 24 },
  }).setOrigin(0.5).setAlpha(0.9);

  this.time.addEvent({ delay: 5000, loop: true, callback: cycleMonitorMsg });

  modeText = this.add.text(12, H - 12, '', {
    fontFamily: '"Courier New", monospace',
    fontSize: '10px', color: '#404058',
  }).setOrigin(0, 1);

  // Boss UI
  bossHPText = this.add.text(W / 2, 8, 'LAST STAND', {
    fontFamily: '"Courier New", monospace',
    fontSize: '9px', color: '#883333',
    letterSpacing: 4,
  }).setOrigin(0.5, 0).setAlpha(0).setDepth(5);

  winText = this.add.text(W / 2, H / 2 - 24, '— BOSS DEFEATED —', {
    fontFamily: '"Courier New", monospace',
    fontSize: '38px', fontStyle: 'bold',
    color: '#ff4400', stroke: '#000000', strokeThickness: 7,
    shadow: { blur: 28, color: '#ff0000', fill: true },
  }).setOrigin(0.5).setAlpha(0).setDepth(20);

  refreshModeText();

  // ── Input ──────────────────────────────────────────────────────────────────
  this.input.on('pointerdown', onPointerDown);
  this.input.on('pointerup',   onPointerUp);

  this.input.keyboard.on('keydown', (evt) => {
    if (evt.key === '1') { setMode('relief'); return; }
    if (evt.key === '2') { setMode('music');  return; }
    if (evt.key === '3') { setMode('boss');   return; }
    if (evt.altKey || evt.ctrlKey || evt.metaKey) return;
    raiseHeld = true;
  });
  this.input.keyboard.on('keyup', () => {
    if (!raiseHeld) return;
    raiseHeld = false;
    onRelease();
  });

  updateHint();
  startTyping();
  scheduleBlink();
}

// ─── Update ───────────────────────────────────────────────────────────────────

function update(_time, delta) {
  const dt = Math.min(delta / 1000, 0.05);

  // ── Raise gun ─────────────────────────────────────────────────────────────
  if (raiseHeld) {
    if (gameState === 'idle') {
      if (typingTween) { typingTween.stop(); a.bob = 0; }
      gameState = 'raising';
      updateHint();
    }
    if (gameState === 'dead' && gameMode !== 'boss' && Date.now() - lastKillTime < COMBO_WINDOW) {
      sc.tweens.killTweensOf(a);
      sc.tweens.add({
        targets: a,
        headTilt: 0, slump: 0, blood: 0, headJolt: 0,
        headGone: 0, headFlyX: 0, headFlyY: 0, headFlyRot: 0,
        duration: 180, ease: 'Back.easeOut',
      });
      bloodSpots = [];
      gameState  = 'raising';
      updateHint();
    }
    if (gameState === 'raising' || gameState === 'aimed') {
      a.gunHeight = Math.min(1, a.gunHeight + RAISE_SPEED * dt);
      if (a.gunHeight >= 1 && gameState === 'raising') {
        a.gunHeight = 1;
        gameState   = 'aimed';
        updateHint();
      }
    }
  }

  // ── Lower gun ─────────────────────────────────────────────────────────────
  if (lowerHeld) {
    a.chargeLevel = 0;
    a.gunHeight = Math.max(0, a.gunHeight - LOWER_SPEED * dt);
    if (a.gunHeight <= 0) { lowerHeld = false; returnToIdle(); return; }
  }

  // ── Mode-specific: wobble / charge / shield ────────────────────────────────
  if (gameMode === 'music') {
    if (a.gunHeight > 0.01) {
      const freq  = BASE_FREQ + dissociation * (PANIC_FREQ - BASE_FREQ);
      wobbleAngle += freq * dt * Math.PI * 2;
      a.wobble     = Math.sin(wobbleAngle) * a.gunHeight;
    } else {
      a.wobble = 0;
    }
    dissociation = Math.max(0, dissociation - DISSOC_DECAY * dt);
    a.tremor     = dissociation > 0.05 ? (Math.random() - 0.5) * dissociation * 18 : 0;

  } else if (gameMode === 'relief') {
    // Gentle cosmetic sway
    if (a.gunHeight > 0.01) {
      reliefSwayAngle += RELIEF_SWAY_FREQ * dt * Math.PI * 2;
      a.wobble = Math.sin(reliefSwayAngle) * RELIEF_SWAY_AMP * a.gunHeight;
    } else {
      a.wobble = 0;
    }
    a.tremor     = 0;
    dissociation = 0;
    // Auto charge while actively holding when aimed
    if (raiseHeld && gameState === 'aimed') {
      a.chargeLevel = Math.min(1, a.chargeLevel + CHARGE_SPEED * dt);
    } else if (!raiseHeld) {
      a.chargeLevel = 0;
    }

  } else { // boss
    // Same gentle sway
    if (a.gunHeight > 0.01) {
      reliefSwayAngle += RELIEF_SWAY_FREQ * dt * Math.PI * 2;
      a.wobble = Math.sin(reliefSwayAngle) * RELIEF_SWAY_AMP * a.gunHeight;
    } else {
      a.wobble = 0;
    }
    a.tremor     = 0;
    dissociation = 0;
    a.chargeLevel = 0;
    // Boss shield pulse
    if (!bossDefeated) {
      const phIdx  = bossPhase - 1;
      const period = BOSS_PHASE_PERIODS[phIdx];
      const duty   = BOSS_PHASE_DUTIES[phIdx];
      shieldCycleT += dt / period;
      if (shieldCycleT >= 1) shieldCycleT -= 1;
      shieldActive = shieldCycleT < duty;
    } else {
      shieldActive = false;
    }
  }

  // Recoil decay
  a.shootRecoil = Math.max(0, a.shootRecoil - dt * 6);

  // Fade miss trails
  for (const t of missTrails) t.alpha -= dt * 1.1;
  missTrails = missTrails.filter(t => t.alpha > 0);

  // Draw
  gfx.clear();
  drawRoom();
  drawStickman();
  updateHint();
}

// ─── Monitor ──────────────────────────────────────────────────────────────────

function cycleMonitorMsg() {
  monitorMsgIdx = (monitorMsgIdx + 1) % MONITOR_MSGS.length;
  sc.tweens.add({
    targets: monitorTextObj, alpha: 0, duration: 300,
    onComplete: () => {
      monitorTextObj.setText(MONITOR_MSGS[monitorMsgIdx]);
      sc.tweens.add({ targets: monitorTextObj, alpha: 0.9, duration: 400 });
    },
  });
}

// ─── Input ────────────────────────────────────────────────────────────────────

function onPointerDown(pointer) {
  if (pointer.rightButtonDown()) { startLower(); return; }
  raiseHeld = true;
}

function onPointerUp(pointer) {
  if (!pointer.leftButtonReleased()) return;
  raiseHeld = false;
  onRelease();
}

function onRelease() {
  if (a.gunHeight >= 0.85) {
    if (gameMode === 'relief') { a.shotCharge = a.chargeLevel; a.chargeLevel = 0; }
    triggerShoot();
  } else if (a.gunHeight > 0.01) {
    startLower();
  }
}

// ─── Shoot ────────────────────────────────────────────────────────────────────

function triggerShoot() {
  if (a.gunHeight < 0.85) return;
  if (gameState === 'idle' || gameState === 'lowering') return;

  // Dead state: combo or boss-block
  if (gameState === 'dead') {
    if (gameMode === 'boss') return;
    if (Date.now() - lastKillTime >= COMBO_WINDOW) return;
    sc.tweens.killTweensOf(a);
    sc.tweens.add({
      targets: a,
      headTilt: 0, slump: 0, blood: 0, headJolt: 0,
      headGone: 0, headFlyX: 0, headFlyY: 0, headFlyRot: 0,
      duration: 140, ease: 'Back.easeOut',
    });
    bloodSpots = [];
    gameState  = 'aimed';
  }

  // Barrel position (shared)
  const lx     = a.slump * -38;
  const ly     = a.slump * 48;
  const hx     = SX + lx * 0.95 - a.headTilt * 18 + a.headJolt;
  const hy     = HEAD_Y + ly * 0.95;
  const gpX    = hx + HEAD_R + 50, gpY = hy;
  const rEndX  = lerp(SX + 52, gpX, a.gunHeight);
  const rEndY  = lerp(DESK_Y - 5, gpY, a.gunHeight)
               + a.wobble * WOBBLE_AMP * a.gunHeight + a.tremor;
  // Barrel tip: gun points from wrist toward head (mirrors drawStickman)
  const _gunAngle = Math.atan2(rEndY - hy, rEndX - hx);
  const barrelX   = rEndX - 32 * Math.cos(_gunAngle);
  const barrelY   = rEndY - 32 * Math.sin(_gunAngle);

  // ── Boss mode ──────────────────────────────────────────────────────────────
  if (gameMode === 'boss' && !bossDefeated) {
    if (shieldActive) {
      // Deflect
      showFeedback('DEFLECTED', '#4488ff');
      a.deflect = 1;
      sc.tweens.add({ targets: a, deflect: 0, duration: 420 });
      sc.tweens.add({ targets: a, flash: 0.4, duration: 40, yoyo: true });
      sc.cameras.main.shake(40, 0.004);
      return;
    }
    // Hit — bullet travels then boss takes damage
    showFeedback('HIT', '#ffdd00');
    bulletStartX = barrelX; bulletStartY = barrelY;
    bulletEndX   = hx + HEAD_R; bulletEndY = hy;
    a.bulletT    = 0;
    sc.tweens.add({
      targets: a, bulletT: 1, duration: 75, ease: 'Linear',
      onComplete: () => {
        sc.tweens.add({ targets: a, headPulse: 1.45, duration: 50, yoyo: true, ease: 'Power3' });
        sc.tweens.add({
          targets: a, flash: 0.75, duration: 40, yoyo: true,
          onComplete: processBossHit,
        });
      },
    });
    return;
  }

  // ── Relief / music mode ───────────────────────────────────────────────────
  const wobbleNorm = a.wobble;
  const isHit     = gameMode === 'relief'
    ? (Math.random() > RELIEF_MISS_CHANCE)          // mostly hits, ~8% rare miss
    : Math.abs(wobbleNorm) < HIT_WINDOW;
  const isPerfect = gameMode === 'relief' ? isHit : Math.abs(wobbleNorm) < PERFECT_WINDOW;

  if (gameMode === 'music') dissociation = Math.min(1, dissociation + DISSOC_PER_SHOT);

  if (gameMode === 'relief') {
    const cl    = a.shotCharge;
    const label = cl >= 0.85 ? 'OVERLOAD' : cl >= 0.5 ? 'CHARGED' : cl >= 0.15 ? 'HIT' : 'TAP';
    const color = cl >= 0.85 ? '#ff2200' : cl >= 0.5 ? '#ff8800' : cl >= 0.15 ? '#ffdd00' : '#aaaaaa';
    showFeedback(label, color);
    // Recoil kick — more at higher charge
    a.shootRecoil = 0.12 + cl * 0.35;
  } else {
    showFeedback(isPerfect ? 'PERFECT!' : isHit ? 'HIT' : 'MISS',
                 isPerfect ? '#00ff88'  : isHit ? '#ffdd00' : '#ff4444');
  }

  if (isHit) {
    bulletStartX = barrelX; bulletStartY = barrelY;
    bulletEndX   = hx + HEAD_R; bulletEndY = hy;
    a.bulletT    = 0;
    sc.tweens.add({
      targets: a, bulletT: 1, duration: 75, ease: 'Linear',
      onComplete: () => {
        const cl = a.shotCharge;
        sc.cameras.main.shake(80 + cl * 100, 0.010 + cl * 0.012);
        // Head snaps left (bullet direction) then settles into death pose
        a.headJolt = -(22 + cl * 18);
        sc.tweens.add({ targets: a, headJolt: 0, duration: 280, ease: 'Back.easeOut' });
        sc.tweens.add({
          targets: a, flash: 1, duration: 45, yoyo: true,
          onYoyo: () => { a.blood = 1; },
          onComplete: () => {
            const byCombo  = comboCount >= 5;
            const byCharge = gameMode === 'relief' && a.shotCharge >= 0.85;
            if (byCombo || byCharge) blowHeadOff();
            doKill();
          },
        });
      },
    });
  } else {
    const dx  = hx - barrelX, dy = hy - barrelY;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    missTrails.push({
      x1: barrelX, y1: barrelY,
      x2: barrelX + (dx / len) * 320,
      y2: barrelY + (dy / len) * 320,
      alpha: 0.9,
    });
    sc.tweens.add({ targets: a, flash: 0.55, duration: 35, yoyo: true });
    sc.cameras.main.shake(65, 0.003 + dissociation * 0.006);
  }
}

// ─── Boss hit sequence ────────────────────────────────────────────────────────

function processBossHit() {
  bossHP = Math.max(0, bossHP - 1);
  killCount++;

  // Crack the armor segment that just broke
  const segIdx      = bossHP; // segment index = new HP value
  armorStates[segIdx] = 'cracking';
  // Generate crack geometry (stored so it doesn't flicker each frame)
  const plateH = Math.ceil((HEAD_R * 2) / BOSS_MAX_HP);
  crackLines[segIdx] = [
    { x1: Phaser.Math.Between(-HEAD_R + 4, -2), y1: Phaser.Math.Between(0, 3),
      x2: Phaser.Math.Between(2, HEAD_R - 5),   y2: Phaser.Math.Between(plateH - 4, plateH) },
    { x1: Phaser.Math.Between(0, HEAD_R - 6),   y1: Phaser.Math.Between(-1, 2),
      x2: Phaser.Math.Between(-HEAD_R + 5, 0),  y2: Phaser.Math.Between(plateH - 3, plateH - 1) },
  ];
  sc.time.delayedCall(420, () => {
    if (gameMode === 'boss' && armorStates[segIdx] === 'cracking') {
      armorStates[segIdx] = 'gone';
      crackLines[segIdx]  = null;
    }
  });

  // Phase transition
  const newPhase = bossHP >= 4 ? 1 : bossHP >= 2 ? 2 : 3;
  if (newPhase !== bossPhase) {
    bossPhase    = newPhase;
    shieldCycleT = 0; // fresh cycle after phase change
    sc.cameras.main.shake(90, 0.012);
  }

  // Taunt at HP=3 (first phase transition)
  if (bossHP === 3) triggerTaunt();

  if (bossHP <= 0) {
    // Boss defeated
    bossDefeated  = true;
    lastHintState = '';
    blowHeadOff();
    gameState = 'dead';
    sc.tweens.add({ targets: a, headTilt: 1, slump: 1, duration: 380, ease: 'Power2' });
    showFeedback('FINAL BLOW', '#ff4400');
    sc.cameras.main.shake(130, 0.018);
    sc.time.delayedCall(600, () => {
      sc.tweens.add({ targets: winText, alpha: 1, duration: 500 });
    });
  } else {
    sc.cameras.main.shake(50, 0.006);
    showFeedback(`${bossHP} HP LEFT`, '#ffaaaa');
  }
}

function triggerTaunt() {
  sc.tweens.add({
    targets: a, tauntArm: 1, duration: 220, ease: 'Back.easeOut',
    yoyo: true, hold: 380,
    onComplete: () => { a.tauntArm = 0; },
  });
}

function resetBossMode() {
  bossHP       = BOSS_MAX_HP;
  bossPhase    = 1;
  bossDefeated = false;
  shieldCycleT = 0;
  shieldActive = false;
  armorStates  = new Array(BOSS_MAX_HP).fill('intact');
  crackLines   = new Array(BOSS_MAX_HP).fill(null);
  a.tauntArm   = 0;
  a.deflect    = 0;
  if (winText) winText.setAlpha(0);
}

// ─── Kill sequence (relief / music) ──────────────────────────────────────────

function doKill() {
  const charge = a.shotCharge;
  const now    = Date.now();
  killCount++;
  comboCount   = (now - lastKillTime < COMBO_WINDOW) ? comboCount + 1 : 1;
  lastKillTime = now;

  const chargeBonus = gameMode === 'relief' ? charge : 0;
  const spots   = Math.min(Math.round(8 + comboCount * 4 + chargeBonus * 22), 42);
  const spreadX = Math.round(60 + comboCount * 12 + chargeBonus * 45);
  const spreadY = Math.round(40 + comboCount *  7 + chargeBonus * 28);
  bloodSpots = [];
  for (let i = 0; i < spots; i++) {
    bloodSpots.push({
      dx: Phaser.Math.Between(10, spreadX),
      dy: Phaser.Math.Between(-spreadY, spreadY),
      r:  Phaser.Math.FloatBetween(3, 8 + comboCount * 0.9 + chargeBonus * 7),
    });
  }

  gameState = 'dead';

  // Pick a random death style
  // 0=slump  1=snapback  2=collapse  3=blowout(head pops)
  const style = Phaser.Math.Between(0, 3);
  a.deathStyle = style;

  if (style === 3) {
    // Blowout: head pops off immediately regardless of combo
    blowHeadOff();
  }

  const dur  = style === 1 ? 190 : style === 2 ? 560 : 370;
  const ease = style === 1 ? 'Back.easeOut' : style === 2 ? 'Power3' : 'Power2';
  sc.tweens.add({ targets: a, headTilt: 1, slump: 1, duration: dur, ease });

  showComboText();
  cycleMonitorMsg();
  updateHint();
}

function blowHeadOff() {
  a.headGone = 1;
  sc.tweens.add({
    targets:    a,
    headFlyX:   Phaser.Math.Between(200, 340),
    headFlyY:   Phaser.Math.Between(-220, -110),
    headFlyRot: Phaser.Math.FloatBetween(5, 11),
    duration:   1100, ease: 'Power2',
  });
}

// ─── Lower / reset ────────────────────────────────────────────────────────────

function startLower() {
  if (gameState === 'idle') return;
  lowerHeld = true;
  raiseHeld = false;
}

function returnToIdle() {
  sc.tweens.killTweensOf(a);

  if (gameMode === 'boss') {
    resetBossMode();
    if (bossHPText) bossHPText.setAlpha(0.75);
  }

  if (a.slump > 0.01) {
    sc.tweens.add({
      targets: a,
      headTilt: 0, slump: 0, blood: 0,
      headGone: 0, headFlyX: 0, headFlyY: 0, headFlyRot: 0,
      duration: 220, ease: 'Back.easeOut',
    });
  } else {
    Object.assign(a, { headTilt:0, slump:0, blood:0, headGone:0,
                       headFlyX:0, headFlyY:0, headFlyRot:0 });
  }
  Object.assign(a, {
    flash:0, bulletT:0, headPulse:1, gunHeight:0,
    wobble:0, tremor:0, chargeLevel:0, shotCharge:0,
    tauntArm:0, deflect:0, shootRecoil:0, deathStyle:0, headJolt:0,
  });
  bloodSpots       = [];
  blinkOn          = false;
  comboCount       = 0;
  dissociation     = Math.max(0, dissociation - 0.3);
  wobbleAngle      = 0;
  reliefSwayAngle  = 0;
  gameState        = 'idle';
  updateHint();
  startTyping();
  scheduleBlink();
}

// ─── UI ───────────────────────────────────────────────────────────────────────

function showFeedback(msg, color) {
  feedbackText.setText(msg).setColor(color).setAlpha(1).setScale(0);
  if (feedbackTimer) { feedbackTimer.remove(); feedbackTimer = null; }
  sc.tweens.killTweensOf(feedbackText);
  sc.tweens.add({ targets: feedbackText, scale: 1, duration: 160, ease: 'Back.easeOut' });
  feedbackTimer = sc.time.delayedCall(700, () => {
    sc.tweens.add({ targets: feedbackText, alpha: 0, duration: 300 });
    feedbackTimer = null;
  });
}

function showComboText() {
  const colors = ['#ffdd00', '#ff9900', '#ff4400', '#ff1100', '#ff00bb'];
  const col    = colors[Math.min(comboCount - 1, colors.length - 1)];
  comboBig.setText(`×${comboCount}`).setColor(col);
  comboSub.setText(
    comboCount > 1
      ? `${comboCount}× COMBO\nyou killed yourself ${killCount} times`
      : `you killed yourself ${killCount} time${killCount !== 1 ? 's' : ''}`
  );
  if (comboFadeTimer) { comboFadeTimer.remove(); comboFadeTimer = null; }
  sc.tweens.killTweensOf(comboBig);
  sc.tweens.killTweensOf(comboSub);
  comboBig.setAlpha(1).setScale(0);
  comboSub.setAlpha(0);
  sc.tweens.add({ targets: comboBig, scale: 1, duration: 200, ease: 'Back.easeOut' });
  sc.tweens.add({ targets: comboSub, alpha: 1, duration: 260, delay: 80 });
  comboFadeTimer = sc.time.delayedCall(2500, () => {
    sc.tweens.add({ targets: [comboBig, comboSub], alpha: 0, duration: 500 });
    comboFadeTimer = null;
  });
}

function setMode(mode) {
  // Hide boss UI when leaving boss
  if (gameMode === 'boss' && mode !== 'boss') {
    if (bossHPText) bossHPText.setAlpha(0);
    if (winText)    winText.setAlpha(0);
  }

  gameMode        = mode;
  lastHintState   = '';
  dissociation    = 0;
  wobbleAngle     = 0;
  reliefSwayAngle = 0;
  a.wobble        = 0;
  a.tremor        = 0;
  a.chargeLevel   = 0;
  a.shotCharge    = 0;
  a.shootRecoil   = 0;

  if (mode === 'boss') {
    resetBossMode();
    if (bossHPText) bossHPText.setAlpha(0.75);
  }

  refreshModeText();
  updateHint();
}

function refreshModeText() {
  if (!modeText) return;
  const r = gameMode === 'relief', m = gameMode === 'music', b = gameMode === 'boss';
  modeText.setText(
    `${r ? '[1]' : ' 1 '} relief   ${m ? '[2]' : ' 2 '} music   ${b ? '[3]' : ' 3 '} last stand`
  ).setColor(r ? '#556677' : m ? '#667755' : '#774444');
}

function updateHint() {
  const key = `${gameState}:${gameMode}:${bossDefeated}`;
  if (key === lastHintState) return;
  lastHintState = key;
  let hint = '';
  switch (gameState) {
    case 'idle':
      hint = 'hold any key  or  left-click  to raise gun'; break;
    case 'raising':
      hint = 'keep holding  ·  release when ready to fire'; break;
    case 'aimed':
      hint = gameMode === 'relief'
        ? 'charging...  release to fire  ·  right-click  to lower'
        : gameMode === 'boss'
          ? 'release to shoot  ·  wait for shield to drop  ·  right-click  to abort'
          : 'release to shoot  ·  right-click  to lower'; break;
    case 'dead':
      hint = (gameMode === 'boss' && bossDefeated)
        ? 'BOSS DEFEATED  ·  right-click  →  play again'
        : 'hold any key  →  combo  ·  right-click  →  lower gun'; break;
  }
  document.getElementById('hint').textContent = hint;
}

// ─── Idle animations ──────────────────────────────────────────────────────────

function startTyping() {
  if (typingTween) typingTween.stop();
  typingTween = sc.tweens.add({
    targets: a, bob: 1, duration: 260, yoyo: true, repeat: -1, ease: 'Sine.easeInOut',
  });
}

function scheduleBlink() {
  sc.time.delayedCall(Phaser.Math.Between(2000, 5500), () => {
    if (gameState !== 'idle') return;
    blinkOn = true;
    sc.time.delayedCall(90, () => { blinkOn = false; scheduleBlink(); });
  });
}

// ─── Room ─────────────────────────────────────────────────────────────────────

function drawRoom() {
  if (gameMode === 'music' && dissociation > 0.3) {
    gfx.fillStyle(0x550000, (dissociation - 0.3) * 0.09);
    gfx.fillRect(0, 0, W, H);
  }

  gfx.fillStyle(0x0b0b1a);
  gfx.fillRect(0, FLOOR_Y, W, H - FLOOR_Y);

  gfx.fillStyle(0x3a2c1e);
  gfx.fillRect(110, DESK_Y, 585, 22);
  gfx.fillStyle(0x4d3a26);
  gfx.fillRect(110, DESK_Y, 585, 6);

  gfx.fillStyle(0x281a0c);
  gfx.fillRect(122, DESK_Y + 22, 14, FLOOR_Y - DESK_Y - 22);
  gfx.fillRect(679, DESK_Y + 22, 14, FLOOR_Y - DESK_Y - 22);

  gfx.fillStyle(0x002266, 0.04);
  gfx.fillRect(110, 70, 290, DESK_Y - 70);

  drawMonitor();
  drawKeyboard();
  drawChair();

  if (gameMode === 'boss') drawHPBar();
}

function drawMonitor() {
  gfx.fillStyle(0x181818);
  gfx.fillRect(MON_X + MON_W / 2 - 10, DESK_Y - 14, 20, 15);
  gfx.fillRect(MON_X + MON_W / 2 - 34, DESK_Y - 2,  68,  8);
  gfx.fillStyle(0x101010);
  gfx.fillRect(MON_X, MON_Y, MON_W, MON_H);
  gfx.fillStyle(0x040e1a);
  gfx.fillRect(MON_X + 8, MON_Y + 8, MON_W - 16, MON_H - 16);
  if (Math.floor(Date.now() / 530) % 2 === 0) {
    gfx.fillStyle(0x33ff77, 0.8);
    gfx.fillRect(MON_X + 14, MON_Y + MON_H - 20, 8, 11);
  }
}

function drawKeyboard() {
  const kx = SX - 68, ky = DESK_Y - 9, kw = 136, kh = 13;
  gfx.fillStyle(0x1a1a1a);
  gfx.fillRect(kx, ky, kw, kh);
  gfx.fillStyle(0x232323);
  for (let c = 0; c < 12; c++) {
    for (let r = 0; r < 2; r++) {
      gfx.fillRect(kx + 4 + c * 10, ky + 3 + r * 5, 8, 4);
    }
  }
}

function drawChair() {
  gfx.fillStyle(0x111111);
  gfx.fillRect(SX - 36, HEAD_Y + 18, 72, 115);
  gfx.fillStyle(0x161616);
  gfx.fillRect(SX - 40, HIP_Y, 80, 14);
  gfx.lineStyle(3, 0x0e0e0e);
  ln(SX - 32, HIP_Y + 14, SX - 38, FLOOR_Y);
  ln(SX + 32, HIP_Y + 14, SX + 38, FLOOR_Y);
}

// ─── Boss HP bar ──────────────────────────────────────────────────────────────

function drawHPBar() {
  const barW = 200, barH = 11, gap = 3;
  const segW = (barW - (BOSS_MAX_HP - 1) * gap) / BOSS_MAX_HP;
  const bx = W / 2 - barW / 2, by = 22;

  // Draw each segment
  for (let i = BOSS_MAX_HP - 1; i >= 0; i--) {
    // HP bar left=first lost (highest index), right=last lost (index 0)
    const dispPos = BOSS_MAX_HP - 1 - i;
    const sx = bx + dispPos * (segW + gap);
    const state = armorStates[i];

    let col, al;
    if (state === 'gone')     { col = 0x1a0000; al = 1; }
    else if (state === 'cracking') { col = 0xff6622; al = 0.85; }
    else {
      // Green → orange → red as health drops (left=full, right=last)
      col = i >= 4 ? 0x22cc44 : i >= 3 ? 0x88cc22 : i >= 2 ? 0xddaa00 : i >= 1 ? 0xdd5500 : 0xdd1100;
      al = 1;
    }
    gfx.fillStyle(col, al);
    gfx.fillRect(sx, by, segW, barH);

    // Shine on top
    if (state !== 'gone') {
      gfx.fillStyle(0xffffff, 0.12);
      gfx.fillRect(sx, by, segW, 3);
    }

    gfx.lineStyle(1, 0x000000, 0.5);
    gfx.strokeRect(sx, by, segW, barH);
  }

  // Outer border
  gfx.lineStyle(1.5, 0x441111, 0.9);
  gfx.strokeRect(bx, by, barW, barH);

  // Flash bar white when any segment is cracking
  if (armorStates.some(s => s === 'cracking')) {
    gfx.fillStyle(0xffffff, 0.25);
    gfx.fillRect(bx, by, barW, barH);
  }
}

// ─── Stickman ─────────────────────────────────────────────────────────────────

function drawStickman() {
  const { bob, gunHeight, wobble, tremor, headTilt, slump, flash, blood,
          headPulse, headGone, headFlyX, headFlyY, headFlyRot, bulletT,
          chargeLevel, shotCharge, tauntArm, shootRecoil, deathStyle, headJolt } = a;

  // Death style multipliers:
  // 0=slump(left)  1=snapback(right)  2=collapse(straight down)  3=blowout(same as 0)
  const DS_LX = [-38,  28, -14, -38];
  const DS_LY = [ 48,  18,  78,  48];
  const DS_HT = [ 18, -22,   7,  18]; // headTilt direction (negative = tilts right)
  const ds = Math.min(3, Math.max(0, deathStyle | 0));

  const lx   = slump * DS_LX[ds];
  const ly   = slump * DS_LY[ds];
  const hx   = SX + lx * 0.95 - headTilt * DS_HT[ds] + headJolt;
  const hy   = HEAD_Y + ly * 0.95;
  const sx   = SX + lx * 0.5;
  const sy   = SH_Y + ly * 0.5;
  const hipX = SX + lx * 0.1;

  // Legs
  gfx.lineStyle(3, 0xdddddd);
  ln(hipX - 8,  HIP_Y,  hipX - 34, KNEE_Y);
  ln(hipX - 34, KNEE_Y, hipX - 34, FLOOR_Y - 5);
  ln(hipX + 8,  HIP_Y,  hipX + 34, KNEE_Y);
  ln(hipX + 34, KNEE_Y, hipX + 34, FLOOR_Y - 5);
  ln(hipX - 34, FLOOR_Y - 5, hipX - 55, FLOOR_Y - 5);
  ln(hipX + 34, FLOOR_Y - 5, hipX + 55, FLOOR_Y - 5);

  // Torso
  ln(sx, sy, hipX, HIP_Y);

  // Left arm
  const kbY    = DESK_Y - 5;
  const bobOff = bob * 5;
  if (tauntArm > 0.01 && gameMode === 'boss') {
    // Taunt: raise left arm toward camera
    const tx = lerp(SX - 52, SX - 88, tauntArm);
    const ty = lerp(kbY + bobOff, HEAD_Y - 28, tauntArm);
    gfx.lineStyle(3, 0xdddddd);
    ln(sx - 12, sy + 10, tx, ty);
    if (tauntArm > 0.65) {
      // Pointing finger
      gfx.lineStyle(2.5, 0xdddddd);
      ln(tx, ty, tx - 10, ty - 16);
    }
  } else {
    gfx.lineStyle(3, 0xdddddd);
    ln(sx - 12, sy + 10, SX - 52, kbY + bobOff);
  }

  // Right arm (gun arm) — recoil applied when shot fires in relief mode
  const tpX   = SX + 52,          tpY = kbY + bobOff;
  const gpX   = hx + HEAD_R + 50, gpY = hy;
  const recoilY = shootRecoil * 18;
  // High-charge anticipation: arm trembles before release
  const chargeJitter = (gameMode === 'relief' && chargeLevel > 0.55)
    ? (Math.random() - 0.5) * ((chargeLevel - 0.55) / 0.45) * 9 : 0;
  const rEndX  = lerp(tpX, gpX, gunHeight);
  const rEndY  = lerp(tpY, gpY, gunHeight) + wobble * WOBBLE_AMP * gunHeight
               + tremor - recoilY * gunHeight + chargeJitter;
  gfx.lineStyle(3, 0xdddddd);
  ln(sx + 12, sy + 10, rEndX, rEndY);

  // Gun angle: barrel points from wrist TOWARD the head
  // atan2(wristY - headY, wristX - headX) makes local -x aim at head
  const gunAngle = Math.atan2(rEndY - hy, rEndX - hx);
  // World-space barrel tip (32px ahead of wrist, in gun direction)
  const btWorldX = rEndX - 32 * Math.cos(gunAngle);
  const btWorldY = rEndY - 32 * Math.sin(gunAngle);

  // ── Gun body ──────────────────────────────────────────────────────────────
  if (gunHeight > 0.15) {
    const ga  = Math.min(1, (gunHeight - 0.15) / 0.5);
    const cl  = chargeLevel;
    const t   = Date.now() * 0.001;
    const isCharging = gameMode === 'relief' && raiseHeld && cl > 0.04;

    const chargeCol = !isCharging ? 0x999999
                    : cl < 0.30   ? 0xddaa44
                    : cl < 0.55   ? 0xff8800
                    : cl < 0.80   ? 0xff4400
                    :               0xff1100;
    const barrelCol = !isCharging ? 0x777777
                    : cl < 0.30   ? 0xbb8833
                    : cl < 0.55   ? 0xdd6600
                    : cl < 0.80   ? 0xee3300
                    :               0xff0000;

    // Energy stream along arm (world-space, drawn before rotation)
    if (isCharging) {
      const armSX = sx + 12, armSY = sy + 10;
      for (let p = 0; p < 6; p++) {
        const phase = ((t * 5.0 + p / 6) % 1);
        const px    = lerp(armSX, rEndX, phase);
        const py    = lerp(armSY, rEndY, phase);
        const pA    = cl * Math.max(0, 1 - Math.abs(phase - 0.5) * 2.4) * 0.85;
        gfx.fillStyle(chargeCol, pA);
        gfx.fillCircle(px, py, 2 + cl * 3);
      }
    }

    // ── Draw gun rotated to match arm direction ───────────────────────────
    gfx.save();
    gfx.translateCanvas(rEndX, rEndY);
    gfx.rotateCanvas(gunAngle);
    // Local coords: (0,0) = hand/wrist, barrel points left (-x)

    // Halo behind gun when charging
    if (isCharging) {
      gfx.fillStyle(chargeCol, cl * 0.25);
      gfx.fillRect(-37, -13, 40, 26);
    }

    // Gun parts
    gfx.fillStyle(chargeCol, ga);
    gfx.fillRect(-22, -5, 22, 10);   // slide / body
    gfx.fillRect(-14,  5, 10, 14);   // grip
    gfx.fillStyle(barrelCol, ga);
    gfx.fillRect(-32, -4, 10,  6);   // barrel

    // Charge progress arc + bloom (in rotated local space)
    if (isCharging) {
      const bloomR = 7 + cl * 22;

      // Circular progress arc from 12 o'clock
      gfx.lineStyle(2.5, chargeCol, cl * 0.95);
      gfx.beginPath();
      gfx.arc(-32, 0, bloomR + 4, -Math.PI / 2, -Math.PI / 2 + cl * Math.PI * 2, false);
      gfx.strokePath();

      // Bloom
      gfx.fillStyle(chargeCol, cl * 0.42);
      gfx.fillCircle(-32, 0, bloomR);
      gfx.fillStyle(chargeCol, cl * 0.90);
      gfx.fillCircle(-32, 0, bloomR * 0.40);
      gfx.fillStyle(0xffffff, cl * 0.80);
      gfx.fillCircle(-32, 0, bloomR * 0.16);

      // Spark rays at 65%+
      if (cl >= 0.65) {
        const rayFrac = (cl - 0.65) / 0.35;
        const rayLen  = 6 + rayFrac * 22;
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * Math.PI * 2 + t * 3.5;
          gfx.lineStyle(1.5, chargeCol, rayFrac * 0.85);
          ln(-32 + Math.cos(ang) * (bloomR + 1), Math.sin(ang) * (bloomR + 1),
             -32 + Math.cos(ang) * (bloomR + 1 + rayLen), Math.sin(ang) * (bloomR + 1 + rayLen));
        }
      }

      // Full charge: pulsing ring + vignette
      if (cl >= 0.85) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 18);
        gfx.lineStyle(3, 0xff1100, pulse * 0.9);
        gfx.strokeCircle(-32, 0, bloomR + 8);
        gfx.lineStyle(1.5, 0xffffff, pulse * 0.55);
        gfx.strokeCircle(-32, 0, bloomR * 0.55);
      }
    }

    gfx.restore();

    // Screen vignette at full charge (world-space, after restore)
    if (isCharging && cl >= 0.85) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 18);
      gfx.fillStyle(0xff0000, pulse * 0.055);
      gfx.fillRect(0, 0, W, H);
    }
  }

  // Aim ring + beat track (music mode)
  if (gameMode === 'music' && gunHeight > 0.35) {
    drawAimRing(hx, hy, gunHeight, wobble);
    drawBeatTrack(gunHeight, wobble);
  }

  // Miss trails
  for (const t of missTrails) {
    gfx.lineStyle(1.5, 0xffff88, t.alpha * 0.65);
    ln(t.x1, t.y1, t.x2, t.y2);
  }

  // Head
  if (headGone < 0.5) {
    gfx.lineStyle(3, 0xdddddd);
    gfx.strokeCircle(hx, hy, HEAD_R * headPulse);
    // Draw face before helmet (helmet covers it)
    slump > 0.75 ? drawDeadFace(hx, hy) : drawFace(hx, hy, gunHeight);
    // Boss overlays
    if (gameMode === 'boss') {
      drawHelmet(hx, hy);
      drawShieldRing(hx, hy);
    }
  }

  // Flying head
  if (headGone > 0.5) {
    gfx.save();
    gfx.translateCanvas(hx + headFlyX, hy + headFlyY);
    gfx.rotateCanvas(headFlyRot);
    gfx.lineStyle(3, 0xdddddd);
    gfx.strokeCircle(0, 0, HEAD_R);
    drawDeadFace(0, 0);
    gfx.restore();
    gfx.fillStyle(0xcc0000, 0.85);
    for (let i = 0; i < 5; i++) {
      gfx.fillCircle(
        hx + Phaser.Math.Between(-7, 7),
        hy + Phaser.Math.Between(HEAD_R - 4, HEAD_R + 16),
        Phaser.Math.Between(3, 9),
      );
    }
  }

  // Bullet in flight
  if (bulletT > 0 && bulletT < 1) {
    const bx = lerp(bulletStartX, bulletEndX, bulletT);
    const by = lerp(bulletStartY, bulletEndY, bulletT);
    gfx.fillStyle(0x888888, 0.35);
    gfx.fillRect(bx + 3, by - 1, 14, 3);
    gfx.fillStyle(0xffee88);
    gfx.fillRect(bx - 6, by - 2,  9, 5);
  }

  // Muzzle flash (scaled by charge in relief mode)
  if (flash > 0) {
    const fx    = btWorldX, fy = btWorldY;
    const boost = 1 + shotCharge * 1.6;
    gfx.fillStyle(0xffdd00, flash * 0.85);
    gfx.fillCircle(fx, fy, 20 * boost);
    gfx.fillStyle(0xffffff, flash);
    gfx.fillCircle(fx, fy, 11 * boost);
    gfx.lineStyle(2, 0xffee55, flash * 0.7);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      ln(fx + Math.cos(ang) * 13 * boost, fy + Math.sin(ang) * 13 * boost,
         fx + Math.cos(ang) * 24 * boost, fy + Math.sin(ang) * 24 * boost);
    }
  }

  // Blood
  if (blood > 0) {
    gfx.fillStyle(0xbb0000, blood);
    for (const s of bloodSpots) {
      gfx.fillCircle(hx + HEAD_R + s.dx, hy + s.dy, s.r);
    }
    gfx.fillRect(hx + HEAD_R - 2, hy - 5, 4, 25 + slump * 38);
  }
}

// ─── Boss: Helmet ─────────────────────────────────────────────────────────────

function drawHelmet(hx, hy) {
  const plateH = Math.ceil((HEAD_R * 2) / BOSS_MAX_HP); // ~9px per plate
  const pw     = HEAD_R * 2 + 8;
  const px     = hx - HEAD_R - 4;

  // Plates (bottom=index 0, top=index 4), drawn bottom→top
  for (let i = 0; i < BOSS_MAX_HP; i++) {
    const state = armorStates[i];
    if (state === 'gone') continue;

    const py        = hy - HEAD_R + i * plateH;
    const cracking  = state === 'cracking';
    const fillAlpha = cracking ? 0.55 : 0.92;
    const fillCol   = cracking ? 0x887755 : (i % 2 === 0 ? 0x445566 : 0x3d4f60);

    // Plate body
    gfx.fillStyle(fillCol, fillAlpha);
    gfx.fillRect(px, py, pw, plateH);

    // Horizontal highlight at top edge
    gfx.fillStyle(0x889aaa, fillAlpha * 0.55);
    gfx.fillRect(px, py, pw, 2);

    // Rivet dots (decorative)
    gfx.fillStyle(0x556677, fillAlpha * 0.8);
    gfx.fillRect(px + 3, py + plateH / 2 - 1, 3, 3);
    gfx.fillRect(px + pw - 6, py + plateH / 2 - 1, 3, 3);

    // Border
    gfx.lineStyle(1, 0x223344, fillAlpha * 0.7);
    gfx.strokeRect(px, py, pw, plateH);

    // Crack lines when cracking
    if (cracking && crackLines[i]) {
      gfx.lineStyle(2, 0xffffff, 0.9);
      for (const c of crackLines[i]) {
        ln(hx + c.x1, py + c.y1, hx + c.x2, py + c.y2);
      }
      // Orange glow on crack
      gfx.lineStyle(3, 0xff6622, 0.45);
      for (const c of crackLines[i]) {
        ln(hx + c.x1, py + c.y1, hx + c.x2, py + c.y2);
      }
    }
  }

  // Dome cap (drawn if any plate remains)
  const anyLeft = armorStates.some(s => s !== 'gone');
  if (anyLeft) {
    gfx.fillStyle(0x556677, 0.93);
    gfx.beginPath();
    gfx.arc(hx, hy, HEAD_R + 6, -Math.PI, 0, false);
    gfx.closePath();
    gfx.fillPath();

    // Dome highlight arc
    gfx.lineStyle(2, 0x8899bb, 0.6);
    gfx.beginPath();
    gfx.arc(hx, hy, HEAD_R + 3, -Math.PI * 0.82, -Math.PI * 0.18, false);
    gfx.strokePath();

    // Visor T-bar (decorative knight visor gap)
    const visY = hy - HEAD_R + 1;
    gfx.fillStyle(0x0a0a14, 0.85);
    gfx.fillRect(hx - 6, visY, 12, 4);        // horizontal bar of T
    gfx.fillRect(hx - 2, visY + 4, 4, 10);   // vertical stem of T
  }
}

// ─── Boss: Shield ring ────────────────────────────────────────────────────────

function drawShieldRing(hx, hy) {
  if (bossDefeated) return;
  const ringR = HEAD_R + 16;
  const t     = Date.now() * 0.001;

  if (shieldActive) {
    // Pulsing blue ring — faster pulse at higher phase
    const pulseFreq = 4 + bossPhase * 2;
    const pulse     = 0.55 + 0.45 * Math.sin(t * pulseFreq);
    const alpha     = 0.5 + 0.35 * pulse;

    // Outer glow
    gfx.lineStyle(8, 0x2244cc, alpha * 0.22);
    gfx.strokeCircle(hx, hy, ringR + 2);
    // Main ring
    gfx.lineStyle(3, 0x4499ff, alpha);
    gfx.strokeCircle(hx, hy, ringR);
    // Inner fill tint
    gfx.fillStyle(0x2244bb, alpha * 0.07);
    gfx.fillCircle(hx, hy, ringR);

    // Rotating shield nodes
    for (let i = 0; i < 4; i++) {
      const ang  = (i / 4) * Math.PI * 2 + t * (1.5 + bossPhase * 0.5);
      const nx   = hx + Math.cos(ang) * ringR;
      const ny   = hy + Math.sin(ang) * ringR;
      gfx.fillStyle(0x88ccff, alpha * 0.85);
      gfx.fillCircle(nx, ny, 4);
    }
  } else {
    // Warning: amber flash as shield is about to come back up
    const duty        = BOSS_PHASE_DUTIES[bossPhase - 1];
    const warnStart   = 1 - 0.18;
    if (shieldCycleT > warnStart) {
      const warnAlpha = ((shieldCycleT - warnStart) / 0.18) * 0.45;
      gfx.lineStyle(2, 0xff9900, warnAlpha);
      gfx.strokeCircle(hx, hy, ringR);
    }
  }

  // Deflect flash (blue sparks)
  if (a.deflect > 0.05) {
    gfx.lineStyle(4, 0x88ccff, a.deflect);
    gfx.strokeCircle(hx, hy, ringR + 5);
    gfx.fillStyle(0x4488ff, a.deflect * 0.18);
    gfx.fillCircle(hx, hy, ringR + 5);
    gfx.fillStyle(0xaaddff, a.deflect * 0.9);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + a.deflect * 2;
      gfx.fillCircle(
        hx + Math.cos(ang) * (ringR + 8),
        hy + Math.sin(ang) * (ringR + 8),
        3.5 * a.deflect,
      );
    }
  }
}

// ─── Aim ring (music mode) ────────────────────────────────────────────────────

function drawAimRing(hx, hy, gh, wobble) {
  const inZone = Math.abs(wobble) < HIT_WINDOW;
  const alpha  = gh * 0.8;
  gfx.lineStyle(2, inZone ? 0x00ff66 : 0x882222, alpha);
  gfx.beginPath();
  gfx.arc(hx, hy, HEAD_R + 13, -Math.PI / 3.5, Math.PI / 3.5, false);
  gfx.strokePath();
  if (inZone) {
    gfx.fillStyle(0x00ff66, alpha * 0.9);
    gfx.fillCircle(hx + HEAD_R + 13, hy, 3);
  }
}

// ─── Beat track (music mode) ──────────────────────────────────────────────────

function drawBeatTrack(gh, wobble) {
  const tx = 722, cy = 295, trackH = 100;
  const alpha  = gh * 0.95;
  const inZone = Math.abs(wobble) < HIT_WINDOW;
  const dotY   = cy + wobble * (trackH / 2);

  gfx.fillStyle(0x0e0e1e, alpha);
  gfx.fillRect(tx - 10, cy - trackH / 2, 20, trackH);
  gfx.fillStyle(0x003322, alpha);
  gfx.fillRect(tx - 10, cy - HIT_WINDOW * trackH / 2, 20, HIT_WINDOW * trackH);
  gfx.fillStyle(0x224422, alpha * 0.8);
  gfx.fillRect(tx - 10, cy - 1, 20, 2);
  gfx.fillStyle(inZone ? 0x00ff66 : 0xff4444, alpha);
  gfx.fillCircle(tx, dotY, 7);
  gfx.fillStyle(inZone ? 0x00ff66 : 0x333333, alpha * 0.6);
  gfx.fillRect(tx - 10, cy - trackH / 2 - 8, 20, 4);
}

// ─── Face ─────────────────────────────────────────────────────────────────────

function drawFace(hx, hy, gunH) {
  if (blinkOn) {
    gfx.lineStyle(2, 0xdddddd);
    ln(hx - 11, hy - 4, hx - 5, hy - 4);
    ln(hx + 5,  hy - 4, hx + 11, hy - 4);
    return;
  }
  if (gunH > 0.25) {
    gfx.fillStyle(0xdddddd);
    gfx.fillCircle(hx - 8, hy - 4, 4.5);
    gfx.fillCircle(hx + 8, hy - 4, 4.5);
    gfx.fillStyle(0x111111);
    gfx.fillCircle(hx - 8, hy - 4, 2);
    gfx.fillCircle(hx + 8, hy - 4, 2);
    gfx.lineStyle(2, 0xdddddd);
    gfx.strokeCircle(hx, hy + 9, 5);
  } else {
    gfx.fillStyle(0xdddddd);
    gfx.fillCircle(hx - 7, hy - 4, 3);
    gfx.fillCircle(hx + 7, hy - 4, 3);
    gfx.lineStyle(2, 0xdddddd);
    ln(hx - 6, hy + 8, hx + 6, hy + 8);
  }
}

function drawDeadFace(hx, hy) {
  gfx.lineStyle(2, 0xdddddd);
  ln(hx - 11, hy - 8, hx - 4, hy - 1);
  ln(hx - 11, hy - 1, hx - 4, hy - 8);
  ln(hx + 4,  hy - 8, hx + 11, hy - 1);
  ln(hx + 4,  hy - 1, hx + 11, hy - 8);
  gfx.strokeCircle(hx, hy + 9, 5);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function ln(x1, y1, x2, y2) {
  gfx.beginPath();
  gfx.moveTo(x1, y1);
  gfx.lineTo(x2, y2);
  gfx.strokePath();
}

function lerp(a, b, t) { return a + (b - a) * t; }
