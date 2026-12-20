// Sky Courier: Ring Run — game loop, input, missions and scoring.
// Take off from the island strip, thread the gold rings over lake and
// town, drop the mail, and bring her home with fuel and hull to spare.

import { MISSIONS, RINGS, KEYS_HELP, clamp } from './config.js';
import { newFlight, stepFlight, dropCargo, say } from './flight.js';
import { drawScene } from './render.js';
import { drawHud } from './hud.js';
import {
  initAudio, updateAudio, ringChime, dropWhistle,
  touchdownThud, fanfare, toggleMute,
} from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let W = 1280;
let H = 720;

function resize() {
  const dpr = Math.min(1.5, window.devicePixelRatio || 1);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');

const game = {
  screen: 'menu', // menu | flying | paused | done | crashed
  missionIndex: 0,
  mission: MISSIONS[0],
  f: null,
  nextIndex: 0,
  passed: RINGS.map(() => false),
  score: 0,
  combo: 0,
  comboUntil: 0,
  elapsed: 0,
  started: false,
  cameraMode: 'chase',
  time: 0,
  muted: false,
  best: loadBest(),
  finishLines: [],
};

function loadBest() {
  try { return JSON.parse(localStorage.getItem('sky-courier-best') || '{}'); }
  catch { return {}; }
}
function saveBest() {
  try { localStorage.setItem('sky-courier-best', JSON.stringify(game.best)); }
  catch { /* private mode: best scores simply do not persist */ }
}

function resetSortie(missionIndex) {
  game.missionIndex = missionIndex;
  game.mission = MISSIONS[missionIndex];
  game.f = newFlight(game.mission);
  game.nextIndex = 0;
  game.passed = RINGS.map(() => false);
  game.score = 0;
  game.combo = 0;
  game.elapsed = 0;
  game.started = false;
  game.screen = 'flying';
  say(game.f, `${game.mission.name} — Shift for throttle, rotate at 50 kt`, game.time, 5);
}

// A scenic backdrop flight behind the menu.
function menuBackdrop() {
  game.mission = MISSIONS[0];
  game.f = newFlight(game.mission);
  Object.assign(game.f, {
    x: 760, y: 205, z: 1120, heading: 2.05, pitch: 0.05, roll: -0.22,
    speed: 56, throttle: 0.72, airborne: true, gearDown: false, fuel: 88,
  });
  game.nextIndex = 2;
  game.passed = RINGS.map((_, i) => i < 2);
  game.score = 450;
  game.elapsed = 96;
}

// Deterministic scenes for screenshots: real renders of the game itself.
function setupShot(name) {
  const presets = {
    cover: { mission: 0, next: 2, camera: 'chase', score: 450, elapsed: 96,
      f: { x: 905, y: 174, z: 998, heading: 1.95, pitch: 0.045, roll: -0.20,
           speed: 57, throttle: 0.74, airborne: true, gearDown: false, fuel: 86, hull: 100 },
      message: 'Over the lake — thread the gold ring!' },
    rings: { mission: 1, next: 5, camera: 'chase', score: 980, elapsed: 187,
      f: { x: 581, y: 196, z: -797, heading: -2.58, pitch: -0.03, roll: 0.16,
           speed: 52, throttle: 0.58, airborne: true, gearDown: false, fuel: 57, hull: 96 },
      parcel: { x: 500, y: 152, z: -925, vx: -8, vz: -14, vy: -6 },
      message: 'Mail away — cargo field gate ahead!' },
    landing: { mission: 0, next: 9, camera: 'chase', score: 1420, elapsed: 264,
      f: { x: 7, y: 48, z: -760, heading: 0.015, pitch: -0.085, roll: 0.03,
           speed: 35, throttle: 0.34, airborne: true, gearDown: true, flaps: true, fuel: 41, hull: 100 },
      message: 'Finals — gear down, flaps set, land on the strip' },
    cockpit: { mission: 2, next: 3, camera: 'cockpit', score: 720, elapsed: 143,
      f: { x: 1270, y: 212, z: 561, heading: 2.80, pitch: 0.02, roll: -0.13,
           speed: 61, throttle: 0.8, airborne: true, gearDown: false, fuel: 38, hull: 92 },
      message: 'Dusk patrol — high ridge ring ahead' },
  };
  const p = presets[name] || presets.cover;
  game.missionIndex = p.mission;
  game.mission = MISSIONS[p.mission];
  game.f = newFlight(game.mission);
  Object.assign(game.f, p.f);
  if (p.parcel) game.f.parcel = p.parcel;
  game.nextIndex = p.next;
  game.passed = RINGS.map((_, i) => i < p.next);
  game.score = p.score;
  game.elapsed = p.elapsed;
  game.cameraMode = p.camera;
  game.screen = 'flying';
  say(game.f, p.message, 0, 9999);
}

const keys = new Set();
const mouse = { down: false, x: 0, y: 0, roll: 0, pitch: 0 };

window.addEventListener('keydown', (e) => {
  initAudio();
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (e.repeat) return;
  keys.add(k);
  if (game.screen === 'menu') {
    if (k === '1' || k === '2' || k === '3') resetSortie(Number(k) - 1);
    if (k === 'enter') resetSortie(game.missionIndex);
    return;
  }
  if (game.screen === 'done' || game.screen === 'crashed') {
    if (k === 'r' || k === 'enter') resetSortie(game.missionIndex);
    if (k === 'm' || k === 'escape') { game.screen = 'menu'; menuBackdrop(); }
    return;
  }
  const f = game.f;
  if (k === 'p' || k === 'escape') {
    game.screen = game.screen === 'paused' ? 'flying' : 'paused';
  } else if (k === 'r') resetSortie(game.missionIndex);
  else if (k === 'c') game.cameraMode = game.cameraMode === 'chase' ? 'cockpit' : 'chase';
  else if (k === 'g' && f.airborne) {
    f.gearDown = !f.gearDown;
    say(f, f.gearDown ? 'Gear down' : 'Gear up — cleaner and faster', game.time, 2);
  } else if (k === 'f') {
    f.flaps = !f.flaps;
    say(f, f.flaps ? 'Flaps set — slower stall, more drag' : 'Flaps up', game.time, 2);
  } else if (k === 'b') f.brakes = !f.brakes;
  else if (k === ' ') {
    if (dropCargo(f, game.time)) dropWhistle();
    else if (game.mission.dropCargo && !f.cargoDropped) {
      say(f, f.airborne ? 'No parcel aboard' : 'Drop the mail once airborne', game.time, 2.5);
    }
  } else if (k === 'm') game.muted = toggleMute();
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

canvas.addEventListener('pointerdown', (e) => {
  initAudio();
  mouse.down = true;
  mouse.x = e.clientX;
  mouse.y = e.clientY;
  if (game.screen === 'menu') {
    const idx = missionCardAt(e.clientX, e.clientY);
    if (idx >= 0) resetSortie(idx);
  }
});
window.addEventListener('pointerup', () => { mouse.down = false; mouse.roll = 0; mouse.pitch = 0; });
window.addEventListener('pointermove', (e) => {
  if (!mouse.down || game.screen !== 'flying') return;
  mouse.roll = clamp((e.clientX - mouse.x) / 170, -1, 1);
  mouse.pitch = clamp((mouse.y - e.clientY) / 170, -1, 1);
});

function readInput() {
  const has = (...ks) => ks.some((k) => keys.has(k));
  return {
    // S / Down pulls the stick back (nose up), like a real yoke.
    pitch: (has('s', 'arrowdown') ? 1 : 0) - (has('w', 'arrowup') ? 1 : 0),
    roll: (has('d', 'arrowright') ? 1 : 0) - (has('a', 'arrowleft') ? 1 : 0),
    throttleDelta: (has('shift') ? 1 : 0) - (has('control') ? 1 : 0),
    mousePitch: mouse.pitch,
    mouseRoll: mouse.roll,
  };
}

function phase() {
  const f = game.f;
  if (!f.airborne && game.nextIndex === 0 && !game.started) return 'takeoff';
  if (game.nextIndex < RINGS.length) return 'rings';
  if (game.mission.dropCargo && !f.cargoDropped) return 'drop';
  return 'land';
}

function checkRings() {
  const f = game.f;
  if (game.nextIndex >= RINGS.length || !f.airborne) return;
  const ring = RINGS[game.nextIndex];
  const d = Math.hypot(f.x - ring.x, f.y - ring.y, f.z - ring.z);
  if (d < ring.r * 0.92) {
    game.passed[game.nextIndex] = true;
    game.combo = game.time < game.comboUntil ? game.combo + 1 : 1;
    game.comboUntil = game.time + 45;
    const centreBonus = d < 11 ? 50 : d < 20 ? 25 : 0;
    const points = 100 + centreBonus + (game.combo - 1) * 15;
    game.score += points;
    ringChime(game.combo);
    say(f, `${ring.label} clear! +${points}${centreBonus ? ' (dead centre)' : ''}`, game.time, 3);
    game.nextIndex++;
    if (game.nextIndex >= RINGS.length) {
      say(f, game.mission.dropCargo && !f.cargoDropped
        ? 'All rings clear — drop the mail, then land'
        : 'All rings clear — bring her home and land', game.time, 5);
    }
  }
}

function finishSortie() {
  const f = game.f;
  const timeBonus = Math.max(0, Math.round((game.mission.timePar - game.elapsed) * 1.2));
  const fuelBonus = Math.round(f.fuel * 2);
  const hullBonus = Math.round(f.hull * 2);
  const landingBonus = { greased: 200, firm: 120, heavy: 40 }[f.touchdownQuality] || 60;
  game.score += timeBonus + fuelBonus + hullBonus + landingBonus + f.cargoScore;
  game.finishLines = [
    [`Rings ${RINGS.length}/${RINGS.length}`, ''],
    ...(game.mission.dropCargo ? [['Mail delivery', `+${f.cargoScore}`]] : []),
    [`Landing (${f.touchdownQuality || 'tidy'})`, `+${landingBonus}`],
    ['Time bonus', `+${timeBonus}`],
    ['Fuel remaining', `+${fuelBonus}`],
    ['Hull intact', `+${hullBonus}`],
  ];
  const prevBest = game.best[game.mission.id] || 0;
  if (game.score > prevBest) {
    game.best[game.mission.id] = game.score;
    saveBest();
    game.finishLines.push(['New personal best!', '']);
  }
  game.screen = 'done';
  fanfare();
}

function update(dt) {
  const f = game.f;
  const wasAirborne = f.airborne;
  stepFlight(f, readInput(), dt, game.mission, game.time);
  if (f.speed > 1) game.started = true;
  if (game.started && !f.crashed) game.elapsed += dt;
  checkRings();
  if (wasAirborne && !f.airborne && !f.crashed) touchdownThud(f.touchdownQuality === 'heavy');
  if (f.crashed) {
    game.screen = 'crashed';
    touchdownThud(true);
    return;
  }
  // Home: all rings done, mail away (if carried), stopped on the strip.
  const objectivesDone = game.nextIndex >= RINGS.length
    && (!game.mission.dropCargo || f.cargoDropped);
  if (objectivesDone && !f.airborne && f.speed < 3 && Math.abs(f.x) < 24
      && f.z > -560 && f.z < 560 && game.started) {
    finishSortie();
  }
  updateAudio(f.throttle, f.speed, f.airborne);
}

// --- overlays -------------------------------------------------------------

function missionCardRect(i) {
  const cardW = Math.min(300, W * 0.27);
  const gap = 18;
  const total = cardW * 3 + gap * 2;
  return { x: W / 2 - total / 2 + i * (cardW + gap), y: H * 0.52, w: cardW, h: 148 };
}
function missionCardAt(x, y) {
  for (let i = 0; i < 3; i++) {
    const r = missionCardRect(i);
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return i;
  }
  return -1;
}

function wrapText(text, x, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxW && line) {
      ctx.fillText(line, x, cy);
      line = word;
      cy += lineH;
    } else line = trial;
  }
  if (line) ctx.fillText(line, x, cy);
  return cy;
}

function drawMenu() {
  ctx.fillStyle = 'rgba(8,20,30,0.42)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#ffc832';
  ctx.font = `900 ${Math.min(76, W * 0.062)}px system-ui, sans-serif`;
  ctx.fillText('SKY COURIER', W / 2, H * 0.17);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${Math.min(30, W * 0.026)}px system-ui, sans-serif`;
  ctx.fillText('— R I N G   R U N —', W / 2, H * 0.17 + 44);
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(238,246,250,0.92)';
  ctx.fillText('Thread the gold rings over lake and town, drop the mail, land her home.', W / 2, H * 0.17 + 82);
  ctx.shadowBlur = 0;

  MISSIONS.forEach((mission, i) => {
    const r = missionCardRect(i);
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.w, r.h, 14);
    ctx.fillStyle = 'rgba(10,26,38,0.82)';
    ctx.fill();
    ctx.strokeStyle = i === 0 ? '#ffc832' : 'rgba(160,200,220,0.5)';
    ctx.lineWidth = i === 0 ? 3 : 1.5;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffc832';
    ctx.font = 'bold 21px system-ui, sans-serif';
    ctx.fillText(mission.name, r.x + 18, r.y + 36);
    ctx.fillStyle = '#eef6fa';
    ctx.font = '15px system-ui, sans-serif';
    wrapText(mission.brief, r.x + 18, r.y + 64, r.w - 36, 20);
    ctx.fillStyle = 'rgba(238,246,250,0.7)';
    ctx.font = '13px system-ui, sans-serif';
    const best = game.best[mission.id];
    ctx.fillText(`Fuel ${mission.fuel}% · wind ${mission.wind} m/s${best ? ` · best ${best}` : ''}`, r.x + 18, r.y + r.h - 16);
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText('Click a mission, or press 1 · 2 · 3', W / 2, H * 0.52 + 186);
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(238,246,250,0.85)';
  const help = KEYS_HELP.slice(0, 6).map(([k, v]) => `${k}: ${v}`).join('   ·   ');
  wrapText(help, W / 2, H - 52, W * 0.9, 20);
}

function drawEndPanel(title, colour, lines, footer) {
  ctx.fillStyle = 'rgba(8,20,30,0.55)';
  ctx.fillRect(0, 0, W, H);
  const pw = Math.min(520, W * 0.8);
  const ph = 190 + lines.length * 30;
  const x = W / 2 - pw / 2;
  const y = H / 2 - ph / 2;
  ctx.beginPath();
  ctx.roundRect(x, y, pw, ph, 18);
  ctx.fillStyle = 'rgba(10,26,38,0.92)';
  ctx.fill();
  ctx.strokeStyle = colour;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = colour;
  ctx.font = '900 40px system-ui, sans-serif';
  ctx.fillText(title, W / 2, y + 62);
  ctx.font = '17px system-ui, sans-serif';
  lines.forEach(([label, value], i) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#eef6fa';
    ctx.fillText(label, x + 44, y + 112 + i * 30);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffc832';
    ctx.fillText(value, x + pw - 44, y + 112 + i * 30);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(`Score ${game.score}`, W / 2, y + ph - 58);
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(238,246,250,0.85)';
  ctx.fillText(footer, W / 2, y + ph - 26);
}

// --- main loop --------------------------------------------------------------

if (shotMode) setupShot(shotMode);
else menuBackdrop();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  game.time += dt;
  if (game.screen === 'flying' && !shotMode) update(dt);
  if (game.screen === 'menu') {
    // Slow scenic bank behind the menu.
    game.f.heading += dt * 0.045;
    game.f.x += Math.sin(game.f.heading) * game.f.speed * dt;
    game.f.z += Math.cos(game.f.heading) * game.f.speed * dt;
  }
  drawScene(ctx, W, H, {
    f: game.f, mission: game.mission, nextIndex: game.nextIndex,
    passed: game.passed, time: game.time, cameraMode: game.cameraMode,
  });
  if (game.screen !== 'menu') {
    drawHud(ctx, W, H, {
      f: game.f, mission: game.mission, nextIndex: game.nextIndex,
      passed: game.passed, score: game.score, elapsed: game.elapsed,
      phase: phase(), time: shotMode ? 0 : game.time, cameraMode: game.cameraMode,
    });
  }
  if (game.screen === 'menu') drawMenu();
  if (game.screen === 'paused') {
    ctx.fillStyle = 'rgba(8,20,30,0.5)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 46px system-ui, sans-serif';
    ctx.fillText('PAUSED', W / 2, H * 0.38);
    ctx.font = '16px system-ui, sans-serif';
    KEYS_HELP.forEach(([k, v], i) => {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffc832';
      ctx.fillText(k, W / 2 - 16, H * 0.46 + i * 25);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#eef6fa';
      ctx.fillText(v, W / 2 + 16, H * 0.46 + i * 25);
    });
  }
  if (game.screen === 'done') {
    drawEndPanel('SORTIE COMPLETE', '#5ad97e', game.finishLines,
      'R fly it again · M back to missions');
  }
  if (game.screen === 'crashed') {
    drawEndPanel('CRASHED', '#ff5a4e', [
      [`Rings cleared`, `${game.passed.filter(Boolean).length} / ${RINGS.length}`],
      ['Hull', '0%'],
      ['Tip', 'flare gently, gear down, under 150 ft/min'],
    ], 'R try again · M back to missions');
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
