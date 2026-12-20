// HUD: compass tape, speed and altitude tapes, engine bars, minimap,
// mission banner and the guide arrow to the next gold ring.

import { RINGS, WORLD, clamp, headingDegrees, wrapAngle } from './config.js';

const INK = '#eef6fa';
const DIM = 'rgba(238,246,250,0.72)';
const PANEL = 'rgba(10,22,32,0.55)';
const GOLD = '#ffc832';

function panel(ctx, x, y, w, h, r = 10) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,200,220,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function compassTape(ctx, w, heading) {
  const tw = Math.min(460, w * 0.44);
  const x0 = w / 2 - tw / 2;
  panel(ctx, x0, 14, tw, 44);
  const deg = headingDegrees(heading);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0 + 4, 16, tw - 8, 40);
  ctx.clip();
  ctx.textAlign = 'center';
  const base = Math.round(deg / 15) * 15;
  for (let d = -75; d <= 75; d += 15) {
    const shown = ((base + d) % 360 + 360) % 360;
    const x = w / 2 + ((base + d - deg) / 60) * (tw / 2);
    const cardinal = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[shown];
    ctx.fillStyle = cardinal ? GOLD : DIM;
    ctx.font = cardinal ? 'bold 19px system-ui, sans-serif' : '13px system-ui, sans-serif';
    ctx.fillText(cardinal || String(shown), x, 40);
    ctx.fillRect(x - 1, 46, 2, cardinal ? 9 : 6);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(w / 2 - 8, 14);
  ctx.lineTo(w / 2 + 8, 14);
  ctx.lineTo(w / 2, 26);
  ctx.closePath();
  ctx.fillStyle = GOLD;
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${String(deg).padStart(3, '0')}°`, w / 2, 76);
}

function tape(ctx, x, y, h, value, unit, label, step, colour, warnBelow) {
  panel(ctx, x, y, 86, h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 3, y + 3, 80, h - 6);
  ctx.clip();
  ctx.textAlign = 'center';
  const first = Math.floor((value - step * 3) / step) * step;
  for (let v = first; v <= value + step * 3; v += step) {
    if (v < 0) continue;
    const ty = y + h / 2 - ((v - value) / step) * (h / 6.4);
    ctx.fillStyle = DIM;
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText(String(Math.round(v)), x + 43, ty + 5);
    ctx.fillRect(x + 8, ty, 12, 2);
    ctx.fillRect(x + 66, ty, 12, 2);
  }
  ctx.restore();
  // Current value window.
  ctx.beginPath();
  ctx.roundRect(x + 6, y + h / 2 - 19, 74, 38, 7);
  ctx.fillStyle = warnBelow !== undefined && value < warnBelow ? '#8c2b22' : '#0d2c3d';
  ctx.fill();
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.font = 'bold 23px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(value)), x + 43, y + h / 2 + 8);
  ctx.fillStyle = colour;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText(`${label} ${unit}`, x + 43, y + h + 18);
}

function bar(ctx, x, y, w, label, frac, colour, text) {
  ctx.fillStyle = DIM;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y + 4);
  ctx.beginPath();
  ctx.roundRect(x + 62, y - 8, w, 13, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(x + 62, y - 8, Math.max(0, w * clamp(frac, 0, 1)), 13, 6);
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText(text, x + 68 + w, y + 4);
}

function minimap(ctx, w, h, f, nextIndex, passed) {
  const size = Math.min(152, h * 0.24);
  const x0 = w - size - 18;
  const y0 = h - size - 18;
  panel(ctx, x0, y0, size, size, 12);
  const toMap = (x, z) => [
    x0 + size / 2 + (x / WORLD.size) * size * 0.92,
    y0 + size / 2 - (z / WORLD.size) * size * 0.92,
  ];
  // Lake, town, drop field, runway.
  const [lx, ly] = toMap(WORLD.lake.x, WORLD.lake.z);
  ctx.beginPath();
  ctx.ellipse(lx, ly, size * 0.11, size * 0.075, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#2e7fa8';
  ctx.fill();
  const [tx, ty] = toMap(WORLD.town.x, WORLD.town.z);
  ctx.fillStyle = '#d8c9a3';
  ctx.fillRect(tx - 7, ty - 7, 14, 14);
  const [dx, dy] = toMap(WORLD.dropField.x, WORLD.dropField.z);
  ctx.beginPath();
  ctx.arc(dx, dy, 7, 0, Math.PI * 2);
  ctx.strokeStyle = '#f07f2e';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  const [rx1, ry1] = toMap(0, -520);
  const [rx2, ry2] = toMap(0, 520);
  ctx.beginPath();
  ctx.moveTo(rx1, ry1);
  ctx.lineTo(rx2, ry2);
  ctx.strokeStyle = '#f4f6f2';
  ctx.lineWidth = 4;
  ctx.stroke();
  // Rings: gold next, teal upcoming, green done.
  RINGS.forEach((ring, i) => {
    const [mx, my] = toMap(ring.x, ring.z);
    ctx.beginPath();
    ctx.arc(mx, my, i === nextIndex ? 6.5 : 4.5, 0, Math.PI * 2);
    ctx.fillStyle = passed[i] ? '#5ad97e' : i === nextIndex ? GOLD : '#5ac8d7';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
  });
  // The plane, as a heading triangle.
  const [px, py] = toMap(f.x, f.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(f.heading);
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(6, 7);
  ctx.lineTo(0, 3.5);
  ctx.lineTo(-6, 7);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#0d2c3d';
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = DIM;
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('N ↑', x0 + 8, y0 + 16);
}

function targetGuide(ctx, w, h, f, nextIndex) {
  if (nextIndex >= RINGS.length) return;
  const ring = RINGS[nextIndex];
  const bearing = Math.atan2(ring.x - f.x, ring.z - f.z);
  const rel = wrapAngle(bearing - f.heading);
  const dist = Math.round(Math.hypot(ring.x - f.x, ring.z - f.z, ring.y - f.y));
  const cx = w / 2;
  const cy = h * 0.30;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rel);
  ctx.beginPath();
  ctx.moveTo(0, -26);
  ctx.lineTo(13, 8);
  ctx.lineTo(0, 0);
  ctx.lineTo(-13, 8);
  ctx.closePath();
  ctx.fillStyle = GOLD;
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,60,0,0.8)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = INK;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 5;
  ctx.fillText(`${ring.label} · ${dist} m`, cx, cy + 34);
  ctx.shadowBlur = 0;
}

export function drawHud(ctx, w, h, state) {
  const { f, mission, nextIndex, passed, score, elapsed, phase } = state;
  compassTape(ctx, w, f.heading);
  const tapeH = Math.min(280, h * 0.39);
  const tapeY = h / 2 - tapeH / 2;
  tape(ctx, 18, tapeY, tapeH, f.speed * 1.944, 'kt', 'SPEED', 20, '#ffd76a', 38);
  tape(ctx, w - 104, tapeY, tapeH, Math.max(0, f.y * 3.281), 'ft', 'ALT', 200, '#7ee2a8');
  // Vertical speed readout under the altitude tape.
  ctx.fillStyle = f.verticalSpeed < -6 ? '#ff8a7a' : DIM;
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const vsFpm = Math.round(f.verticalSpeed * 196.85 / 50) * 50;
  ctx.fillText(`VS ${vsFpm > 0 ? '+' : ''}${vsFpm} fpm`, w - 61, tapeY + tapeH + 40);
  const cockpit = state.cameraMode === 'cockpit';

  // Mission card, top left.
  panel(ctx, 18, 14, 268, 92);
  ctx.textAlign = 'left';
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText(`SKY COURIER — ${mission.name}`, 32, 40);
  ctx.fillStyle = INK;
  ctx.font = '15px system-ui, sans-serif';
  const ringsDone = passed.filter(Boolean).length;
  ctx.fillText(`Rings ${ringsDone} / ${RINGS.length}`, 32, 64);
  ctx.fillStyle = DIM;
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText(phase === 'takeoff' ? 'Throttle up (Shift), rotate at 50 kt'
    : phase === 'rings' ? `Next: ${RINGS[nextIndex]?.label || '—'}`
    : phase === 'drop' ? 'Over the orange field: SPACE to drop'
    : phase === 'land' ? 'Land on the strip, gear down (G), brake (B)'
    : '', 32, 86);
  // Ring pips.
  RINGS.forEach((_, i) => {
    ctx.beginPath();
    ctx.arc(150 + i * 15, 59, 5, 0, Math.PI * 2);
    ctx.fillStyle = passed[i] ? '#5ad97e' : i === nextIndex ? GOLD : 'rgba(255,255,255,0.25)';
    ctx.fill();
  });

  // Score and clock, top right.
  panel(ctx, w - 196, 14, 178, 64);
  ctx.textAlign = 'right';
  ctx.fillStyle = INK;
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(String(score), w - 34, 44);
  ctx.fillStyle = DIM;
  ctx.font = '13px system-ui, sans-serif';
  const mm = String(Math.floor(elapsed / 60)).padStart(2, '0');
  const ss = String(Math.floor(elapsed % 60)).padStart(2, '0');
  ctx.fillText(`SCORE   ${mm}:${ss}`, w - 34, 66);

  // Engine bars, bottom left (the cockpit dashboard shows these instead).
  if (!cockpit) {
  panel(ctx, 18, h - 118, 292, 100);
  bar(ctx, 32, h - 92, 150, 'THROTTLE', f.throttle, '#7ec8e2', `${Math.round(f.throttle * 100)}%`);
  bar(ctx, 32, h - 64, 150, 'FUEL', f.fuel / 100, f.fuel < 18 ? '#ff5a4e' : '#f0a832', `${Math.round(f.fuel)}%`);
  bar(ctx, 32, h - 36, 150, 'HULL', f.hull / 100, f.hull < 35 ? '#ff5a4e' : '#5ad97e', `${Math.round(f.hull)}%`);

  minimap(ctx, w, h, f, nextIndex, passed);
  }
  if (f.airborne) targetGuide(ctx, w, h, f, nextIndex);

  // Centre reticle with pitch ladder marks.
  ctx.strokeStyle = 'rgba(255,215,106,0.9)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 17, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w / 2 - 44, h / 2); ctx.lineTo(w / 2 - 24, h / 2);
  ctx.moveTo(w / 2 + 24, h / 2); ctx.lineTo(w / 2 + 44, h / 2);
  ctx.stroke();

  // Warnings.
  const warnings = [];
  if (f.stalled) warnings.push(['STALL — nose down, add power', '#ff5a4e']);
  else if (f.fuel <= 0 && f.airborne) warnings.push(['ENGINE OUT — glide to the strip', '#ff5a4e']);
  else if (f.fuel < 15) warnings.push(['LOW FUEL', '#f0a832']);
  if (f.airborne && !f.gearDown && f.y < 70) warnings.push(['GEAR UP — press G before landing', '#f0a832']);
  warnings.forEach(([text, colour], i) => {
    ctx.fillStyle = colour;
    ctx.font = 'bold 21px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 6;
    ctx.fillText(text, w / 2, h * 0.20 + i * 30);
    ctx.shadowBlur = 0;
  });

  // Transient message from the flight model.
  if (f.message && state.time < f.messageUntil) {
    ctx.fillStyle = INK;
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 7;
    ctx.fillText(f.message, w / 2, cockpit ? h * 0.68 : h * 0.84);
    ctx.shadowBlur = 0;
  }
}
