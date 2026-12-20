// Renderer: a hand-rolled perspective painter on a 2D canvas.
// Sky, patchwork terrain, lake, town, runway, gold rings, and the
// courier plane itself in chase view — or its lit cockpit.

import { RINGS, RUNWAY, WORLD, clamp } from './config.js';
import {
  terrainHeight, groundColour, treesNear, townHouses,
  airfieldBuildings, cloudsNear, hash2,
} from './world.js';

const HOUSES = townHouses();
const BUILDINGS = airfieldBuildings();

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function norm(v) {
  const m = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / m, v[1] / m, v[2] / m];
}
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * f), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * f), 0, 255);
  const b = clamp(Math.round((n & 255) * f), 0, 255);
  return `rgb(${r},${g},${b})`;
}

export function makeCamera(f, mode) {
  const back = mode === 'cockpit' ? 0 : 37;
  const up = mode === 'cockpit' ? 3.4 : 13.5;
  const camPitch = f.pitch * 0.55 - 0.045;
  const fx = Math.sin(f.heading), fz = Math.cos(f.heading);
  const pos = [f.x - fx * back, f.y + up, f.z - fz * back];
  const fwd = norm([fx * Math.cos(camPitch), Math.sin(camPitch), fz * Math.cos(camPitch)]);
  const right = norm(cross([0, 1, 0], fwd));
  const camUp = cross(fwd, right);
  return { pos, fwd, right, up: camUp };
}

export function projector(cam, w, h, rollTilt) {
  const focal = h * 0.98;
  const cx = w / 2, cy = h / 2;
  const cosT = Math.cos(rollTilt), sinT = Math.sin(rollTilt);
  return (x, y, z) => {
    const dx = x - cam.pos[0], dy = y - cam.pos[1], dz = z - cam.pos[2];
    const zc = dx * cam.fwd[0] + dy * cam.fwd[1] + dz * cam.fwd[2];
    if (zc < 2.5) return null;
    const xc = dx * cam.right[0] + dy * cam.right[1] + dz * cam.right[2];
    const yc = dx * cam.up[0] + dy * cam.up[1] + dz * cam.up[2];
    let sx = (xc / zc) * focal;
    let sy = -(yc / zc) * focal;
    const rx = sx * cosT - sy * sinT;
    const ry = sx * sinT + sy * cosT;
    return { x: cx + rx, y: cy + ry, z: zc, s: focal / zc };
  };
}

function poly(ctx, pts, fill, stroke) {
  if (pts.some((p) => !p)) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
}

function drawSky(ctx, w, h, f, dusk, project) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (dusk) {
    grad.addColorStop(0, '#2c3a63');
    grad.addColorStop(0.45, '#7a5a7e');
    grad.addColorStop(0.72, '#e08a52');
    grad.addColorStop(1, '#f2b06e');
  } else {
    grad.addColorStop(0, '#3d7dc4');
    grad.addColorStop(0.5, '#79b4e0');
    grad.addColorStop(0.78, '#c4e2f2');
    grad.addColorStop(1, '#e8f3e9');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // The sun, fixed over the south-east ridge.
  const sun = project(f.x + 5200, 1500, f.z - 6800);
  if (sun) {
    const glow = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, 190);
    glow.addColorStop(0, dusk ? 'rgba(255,190,110,0.95)' : 'rgba(255,246,200,0.95)');
    glow.addColorStop(0.25, 'rgba(255,220,150,0.45)');
    glow.addColorStop(1, 'rgba(255,220,150,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sun.x - 200, sun.y - 200, 400, 400);
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, dusk ? 34 : 26, 0, Math.PI * 2);
    ctx.fillStyle = dusk ? '#ffb066' : '#fff6cf';
    ctx.fill();
  }

  // Two parallax mountain silhouettes on the horizon.
  for (const layer of [{ base: 0.585, amp: 46, col: dusk ? '#4a4468' : '#7d9db8', seed: 3 },
                       { base: 0.615, amp: 30, col: dusk ? '#3a3a55' : '#5f87a3', seed: 17 }]) {
    ctx.beginPath();
    ctx.moveTo(0, h * layer.base + 60);
    const offset = -f.heading * 340;
    for (let sx = 0; sx <= w; sx += 26) {
      const idx = Math.floor((sx + offset) / 130);
      const peak = hash2(idx, layer.seed) * layer.amp + hash2(idx + 50, layer.seed) * 14;
      ctx.lineTo(sx, h * layer.base - peak + f.pitch * 120);
    }
    ctx.lineTo(w, h * layer.base + 60);
    ctx.closePath();
    ctx.fillStyle = layer.col;
    ctx.globalAlpha = 0.55;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawTerrain(ctx, w, h, f, dusk, project) {
  const step = 115;
  const radius = 1750;
  const cx = Math.round(f.x / step) * step;
  const cz = Math.round(f.z / step) * step;
  const quads = [];
  for (let gx = cx - radius; gx < cx + radius; gx += step) {
    for (let gz = cz - radius; gz < cz + radius; gz += step) {
      const mx = gx + step / 2, mz = gz + step / 2;
      const mh = terrainHeight(mx, mz);
      const pts = [
        project(gx, terrainHeight(gx, gz), gz),
        project(gx + step, terrainHeight(gx + step, gz), gz),
        project(gx + step, terrainHeight(gx + step, gz + step), gz + step),
        project(gx, terrainHeight(gx, gz + step), gz + step),
      ];
      if (pts.some((p) => !p)) continue;
      const depth = Math.hypot(mx - f.x, mz - f.z);
      quads.push({ pts, depth, colour: groundColour(mx, mz, mh, dusk), mx, mz, mh });
    }
  }
  quads.sort((a, b) => b.depth - a.depth);
  for (const q of quads) {
    const haze = clamp(1 - q.depth / 2600, 0.25, 1);
    poly(ctx, q.pts, shade(q.colour, 0.72 + haze * 0.38));
  }
  // A pale road from the town to the airfield.
  ctx.lineCap = 'round';
  for (let t = 0; t < 1; t += 0.04) {
    const x1 = WORLD.town.x + (0 - WORLD.town.x) * t;
    const z1 = WORLD.town.z + (-260 - WORLD.town.z) * t + Math.sin(t * 9) * 60;
    const x2 = WORLD.town.x + (0 - WORLD.town.x) * (t + 0.04);
    const z2 = WORLD.town.z + (-260 - WORLD.town.z) * (t + 0.04) + Math.sin((t + 0.04) * 9) * 60;
    const a = project(x1, terrainHeight(x1, z1) + 0.6, z1);
    const b = project(x2, terrainHeight(x2, z2) + 0.6, z2);
    if (a && b) {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = 'rgba(222,210,180,0.85)';
      ctx.lineWidth = Math.max(1, 7 * a.s);
      ctx.stroke();
    }
  }
}

function drawRunway(ctx, f, project, time) {
  const hw = RUNWAY.halfWidth;
  const seg = 65;
  for (let z = RUNWAY.zSouth; z < RUNWAY.zNorth; z += seg) {
    const quad = [
      project(-hw, 0.4, z), project(hw, 0.4, z),
      project(hw, 0.4, z + seg), project(-hw, 0.4, z + seg),
    ];
    poly(ctx, quad, (z / seg) % 2 === 0 ? '#3c4147' : '#43484f');
  }
  // Edge lines, centreline dashes and threshold piano keys.
  ctx.lineCap = 'butt';
  for (const side of [-1, 1]) {
    const a = project(side * (hw - 1), 0.7, RUNWAY.zSouth);
    const b = project(side * (hw - 1), 0.7, RUNWAY.zNorth);
    if (a && b) {
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = '#f4f6f2'; ctx.lineWidth = Math.max(1, 1.1 * a.s); ctx.stroke();
    }
  }
  for (let z = RUNWAY.zSouth + 30; z < RUNWAY.zNorth - 20; z += 52) {
    const a = project(0, 0.7, z);
    const b = project(0, 0.7, z + 26);
    if (a && b) {
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1, 1.5 * a.s); ctx.stroke();
    }
  }
  for (const zEnd of [RUNWAY.zSouth + 8, RUNWAY.zNorth - 8]) {
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const dir = zEnd < 0 ? 1 : -1;
      poly(ctx, [
        project(i * 4 - 1.2, 0.7, zEnd), project(i * 4 + 1.2, 0.7, zEnd),
        project(i * 4 + 1.2, 0.7, zEnd + dir * 22), project(i * 4 - 1.2, 0.7, zEnd + dir * 22),
      ], '#ffffff');
    }
  }
  // Runway edge lights, amber, blinking in sequence toward the far end.
  for (let z = RUNWAY.zSouth; z <= RUNWAY.zNorth; z += 86) {
    for (const side of [-1, 1]) {
      const p = project(side * (hw + 3), 1.6, z);
      if (!p) continue;
      const lit = ((z / 86 + Math.floor(time * 2.2)) % 4) === 0;
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(1.5 * p.s, 1.2, 5), 0, Math.PI * 2);
      ctx.fillStyle = lit ? '#ffd76a' : '#c98f2e';
      ctx.fill();
    }
  }
  // The windsock by the tower.
  const poleBase = project(64, terrainHeight(64, -40), -40);
  const poleTop = project(64, terrainHeight(64, -40) + 11, -40);
  if (poleBase && poleTop) {
    ctx.beginPath(); ctx.moveTo(poleBase.x, poleBase.y); ctx.lineTo(poleTop.x, poleTop.y);
    ctx.strokeStyle = '#e8ecee'; ctx.lineWidth = Math.max(1, 0.5 * poleTop.s); ctx.stroke();
    const flap = Math.sin(time * 6) * 2;
    poly(ctx, [
      poleTop,
      { x: poleTop.x + 34 * poleTop.s * 0.14, y: poleTop.y + (3 + flap) * poleTop.s * 0.14 },
      { x: poleTop.x + 34 * poleTop.s * 0.14, y: poleTop.y + (9 + flap) * poleTop.s * 0.14 },
      { x: poleTop.x, y: poleTop.y + 12 * poleTop.s * 0.14 },
    ], '#f07f2e');
  }
}

function drawBox(ctx, b, project, camPos) {
  const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2;
  const z0 = b.z - b.d / 2, z1 = b.z + b.d / 2;
  const y0 = b.y, y1 = b.y + b.h;
  const c = [
    [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1],
    [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1],
  ].map((p) => project(p[0], p[1], p[2]));
  if (c.some((p) => !p)) return;
  const faces = [
    { idx: [0, 1, 5, 4], n: [0, 0, -1], col: b.wall },
    { idx: [1, 2, 6, 5], n: [1, 0, 0], col: shade(b.wall, 0.82) },
    { idx: [2, 3, 7, 6], n: [0, 0, 1], col: shade(b.wall, 0.92) },
    { idx: [3, 0, 4, 7], n: [-1, 0, 0], col: shade(b.wall, 0.72) },
  ];
  for (const face of faces) {
    const toCam = [camPos[0] - b.x, 0, camPos[2] - b.z];
    if (face.n[0] * toCam[0] + face.n[2] * toCam[2] <= 0) continue;
    poly(ctx, face.idx.map((i) => c[i]), face.col);
  }
  // Pitched roof: ridge along the longer side, or a spire for towers.
  if (b.tower) {
    const apex = project(b.x, y1 + b.h * 0.55, b.z);
    if (apex) {
      poly(ctx, [c[4], c[5], apex], shade(b.roof, 0.9));
      poly(ctx, [c[5], c[6], apex], b.roof);
      poly(ctx, [c[6], c[7], apex], shade(b.roof, 0.8));
      poly(ctx, [c[7], c[4], apex], shade(b.roof, 0.7));
    }
  } else {
    const ridgeY = y1 + b.h * 0.42;
    const r0 = project(b.x, ridgeY, z0 - 1);
    const r1 = project(b.x, ridgeY, z1 + 1);
    if (r0 && r1) {
      poly(ctx, [c[4], c[5], r0], shade(b.roof, 0.85));
      poly(ctx, [c[7], c[6], r1], shade(b.roof, 0.85));
      poly(ctx, [c[5], c[6], r1, r0], b.roof);
      poly(ctx, [c[4], c[7], r1, r0], shade(b.roof, 0.68));
    }
  }
  // Lit windows on the tower.
  if (b.tower) {
    for (let i = 0; i < 4; i++) {
      const p = project(b.x, y0 + b.h * (0.25 + i * 0.18), b.z - b.d / 2 - 0.3);
      if (p) {
        ctx.fillStyle = '#ffd76a';
        const s = clamp(2.2 * p.s, 1, 7);
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s * 1.4);
      }
    }
  }
}

function drawTreesAndBuildings(ctx, f, project, camPos) {
  const items = [];
  for (const t of treesNear(f.x, f.z, 1050)) {
    items.push({ d: Math.hypot(t.x - f.x, t.z - f.z), draw: () => {
      const base = project(t.x, t.y, t.z);
      const top = project(t.x, t.y + 17 * t.s, t.z);
      if (!base || !top) return;
      const halfW = clamp(6.5 * t.s * base.s, 1, 60);
      ctx.beginPath();
      ctx.moveTo(base.x - halfW, base.y);
      ctx.lineTo(top.x, top.y);
      ctx.lineTo(base.x + halfW, base.y);
      ctx.closePath();
      ctx.fillStyle = t.pine ? '#2e5d3a' : '#477a3d';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(base.x - halfW * 0.55, base.y - (base.y - top.y) * 0.38);
      ctx.lineTo(top.x, top.y - (base.y - top.y) * 0.12);
      ctx.lineTo(base.x + halfW * 0.55, base.y - (base.y - top.y) * 0.38);
      ctx.closePath();
      ctx.fillStyle = t.pine ? '#386b45' : '#578c49';
      ctx.fill();
    } });
  }
  for (const b of [...HOUSES, ...BUILDINGS]) {
    const d = Math.hypot(b.x - f.x, b.z - f.z);
    if (d > 2400) continue;
    items.push({ d, draw: () => drawBox(ctx, b, project, camPos) });
  }
  items.sort((a, b) => b.d - a.d);
  for (const item of items) item.draw();
}

function drawRings(ctx, f, project, nextIndex, passed, time) {
  // Cargo drop field: orange target circle on the grass.
  const field = WORLD.dropField;
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const x = field.x + Math.cos(a) * field.radius;
    const z = field.z + Math.sin(a) * field.radius;
    const p = project(x, terrainHeight(x, z) + 1.2, z);
    if (!p) continue;
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = 'rgba(240,127,46,0.9)';
  ctx.lineWidth = 3;
  ctx.stroke();

  const order = RINGS.map((ring, i) => ({ ring, i, d: Math.hypot(ring.x - f.x, ring.z - f.z) }))
    .sort((a, b) => b.d - a.d);
  for (const { ring, i } of order) {
    const prev = i === 0 ? { x: 0, y: 40, z: RUNWAY.zNorth } : RINGS[i - 1];
    const dir = norm([ring.x - prev.x, ring.y - prev.y, ring.z - prev.z]);
    const u = norm(cross(dir, [0, 1, 0]));
    const v = cross(dir, u);
    const isNext = i === nextIndex;
    const pulse = isNext ? 1 + Math.sin(time * 4) * 0.045 : 1;
    const pts = [];
    for (let k = 0; k <= 42; k++) {
      const a = (k / 42) * Math.PI * 2;
      const px = ring.x + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * ring.r * pulse;
      const py = ring.y + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * ring.r * pulse;
      const pz = ring.z + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * ring.r * pulse;
      pts.push(project(px, py, pz));
    }
    if (pts.some((p) => !p)) continue;
    // Beacon pillar so the next ring can be found from anywhere.
    if (isNext) {
      const top = project(ring.x, ring.y + 130, ring.z);
      const bottom = project(ring.x, terrainHeight(ring.x, ring.z), ring.z);
      if (top && bottom) {
        const grad = ctx.createLinearGradient(top.x, top.y, bottom.x, bottom.y);
        grad.addColorStop(0, 'rgba(255,205,64,0)');
        grad.addColorStop(1, 'rgba(255,205,64,0.35)');
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(bottom.x, bottom.y);
        ctx.strokeStyle = grad;
        ctx.lineWidth = clamp(3.2 * bottom.s, 2, 26);
        ctx.stroke();
      }
    }
    const centre = project(ring.x, ring.y, ring.z);
    const width = centre ? clamp(1.7 * centre.s, 1.5, 15) : 3;
    ctx.beginPath();
    pts.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    if (passed[i]) {
      ctx.strokeStyle = 'rgba(110,220,140,0.55)';
      ctx.lineWidth = width * 0.7;
    } else if (isNext) {
      ctx.strokeStyle = 'rgba(255,190,40,0.35)';
      ctx.lineWidth = width * 2.6;
      ctx.stroke();
      ctx.beginPath();
      pts.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.strokeStyle = '#ffc832';
      ctx.lineWidth = width;
    } else {
      ctx.strokeStyle = 'rgba(90,200,215,0.75)';
      ctx.lineWidth = width * 0.8;
    }
    ctx.stroke();
    // Chevron markers at the ring's cardinal points.
    if (isNext && centre) {
      ctx.fillStyle = '#fff3c4';
      for (const k of [0, 10, 21, 31]) {
        const p = pts[k];
        ctx.beginPath();
        ctx.arc(p.x, p.y, clamp(width * 0.55, 2, 8), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawClouds(ctx, f, project, dusk) {
  const clouds = cloudsNear(f.x, f.z)
    .map((c) => ({ c, d: Math.hypot(c.x - f.x, c.z - f.z) }))
    .sort((a, b) => b.d - a.d);
  for (const { c } of clouds) {
    const p = project(c.x, c.y, c.z);
    if (!p) continue;
    const wdt = c.s * p.s;
    if (wdt < 8) continue;
    ctx.fillStyle = dusk ? 'rgba(250,205,180,0.75)' : 'rgba(255,255,255,0.82)';
    for (const [ox, oy, s] of [[0, 0, 1], [-0.45, 0.08, 0.66], [0.45, 0.06, 0.72], [0.1, -0.16, 0.6]]) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * wdt, p.y + oy * wdt * 0.4, wdt * 0.5 * s, wdt * 0.16 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawParcel(ctx, f, project) {
  if (!f.parcel) return;
  const p = project(f.parcel.x, f.parcel.y, f.parcel.z);
  if (!p) return;
  const s = clamp(3.2 * p.s, 3, 42);
  ctx.beginPath();
  ctx.arc(p.x, p.y - s * 0.9, s * 0.85, Math.PI, 0);
  ctx.closePath();
  ctx.fillStyle = '#f07f2e';
  ctx.fill();
  ctx.strokeStyle = 'rgba(60,40,20,0.7)';
  ctx.lineWidth = 1.2;
  for (const ox of [-0.8, 0, 0.8]) {
    ctx.beginPath();
    ctx.moveTo(p.x + ox * s * 0.85, p.y - s * 0.9);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
  ctx.fillStyle = '#8a5a2e';
  ctx.fillRect(p.x - s * 0.32, p.y, s * 0.64, s * 0.5);
  ctx.strokeStyle = '#5d3c1c';
  ctx.strokeRect(p.x - s * 0.32, p.y, s * 0.64, s * 0.5);
}

// The courier plane from behind and slightly above: cream fuselage,
// teal wings, orange cheatline, spinning prop, lit nav lights.
export function drawPlaneChase(ctx, w, h, f, time) {
  const scale = Math.min(w, h) / 760;
  const cx = w / 2;
  const cy = h * 0.60 - f.pitch * h * 0.1;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(f.roll * 0.88);
  ctx.scale(scale, scale);
  const flapDrop = f.flaps ? 9 : 0;

  // Propeller disc, a translucent blur ahead of the nose.
  ctx.beginPath();
  ctx.ellipse(0, -52, 58, 58, 0, 0, Math.PI * 2);
  ctx.fillStyle = f.throttle > 0.04 ? 'rgba(40,44,52,0.16)' : 'rgba(40,44,52,0.05)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,44,52,0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();
  if (f.throttle <= 0.04) {
    ctx.beginPath();
    ctx.moveTo(-52, -86); ctx.lineTo(52, -18);
    ctx.strokeStyle = '#2c3038'; ctx.lineWidth = 7; ctx.stroke();
  }

  // Main wings with slight dihedral, ailerons and flap lines.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 14, -34);
    ctx.lineTo(side * 196, -6 + (side < 0 ? 0 : 0));
    ctx.lineTo(side * 200, 8);
    ctx.lineTo(side * 120, 22 + flapDrop * 0.4);
    ctx.lineTo(side * 18, 16);
    ctx.closePath();
    ctx.fillStyle = '#177e89';
    ctx.fill();
    ctx.strokeStyle = '#0d5560';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(side * 60, 4 + flapDrop * 0.3);
    ctx.lineTo(side * 196, 4);
    ctx.strokeStyle = 'rgba(8,60,70,0.65)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Wing tip and navigation light: red port, green starboard.
    ctx.beginPath();
    ctx.arc(side * 197, 1, 6, 0, Math.PI * 2);
    const blink = Math.sin(time * 5.2) > 0.55;
    ctx.fillStyle = side < 0 ? (blink ? '#ff5a4e' : '#b03028') : (blink ? '#5aff8a' : '#1e9e4a');
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SKY-1', -118, 13);

  // Fuselage, tapering to the tail.
  ctx.beginPath();
  ctx.moveTo(0, -74);
  ctx.bezierCurveTo(27, -70, 34, -38, 30, 2);
  ctx.bezierCurveTo(26, 44, 15, 92, 7, 118);
  ctx.lineTo(-7, 118);
  ctx.bezierCurveTo(-15, 92, -26, 44, -30, 2);
  ctx.bezierCurveTo(-34, -38, -27, -70, 0, -74);
  ctx.closePath();
  const body = ctx.createLinearGradient(-34, 0, 34, 0);
  body.addColorStop(0, '#d9cfb8');
  body.addColorStop(0.5, '#f6efdc');
  body.addColorStop(1, '#cfc2a6');
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = '#9a8c6c';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Orange cheatline.
  ctx.beginPath();
  ctx.moveTo(-30, 26);
  ctx.quadraticCurveTo(0, 36, 30, 26);
  ctx.lineTo(27, 44);
  ctx.quadraticCurveTo(0, 54, -27, 44);
  ctx.closePath();
  ctx.fillStyle = '#f07f2e';
  ctx.fill();
  // Canopy with a sky reflection.
  ctx.beginPath();
  ctx.ellipse(0, -26, 19, 30, 0, 0, Math.PI * 2);
  const glass = ctx.createLinearGradient(-18, -52, 18, 0);
  glass.addColorStop(0, '#bfe6f5');
  glass.addColorStop(0.55, '#4d84a8');
  glass.addColorStop(1, '#2c4d68');
  ctx.fillStyle = glass;
  ctx.fill();
  ctx.strokeStyle = '#20303e';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-6, -38, 6, 13, -0.4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fill();
  // Spinner and exhaust puffs at high throttle.
  ctx.beginPath();
  ctx.arc(0, -52, 9, 0, Math.PI * 2);
  ctx.fillStyle = '#f07f2e';
  ctx.fill();
  ctx.strokeStyle = '#b85a1a';
  ctx.stroke();

  // Tailplane and fin with the courier sun badge.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 6, 104);
    ctx.lineTo(side * 76, 122);
    ctx.lineTo(side * 74, 134);
    ctx.lineTo(side * 6, 124);
    ctx.closePath();
    ctx.fillStyle = '#177e89';
    ctx.fill();
    ctx.strokeStyle = '#0d5560';
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(0, 78);
  ctx.lineTo(4, 128);
  ctx.lineTo(-4, 128);
  ctx.closePath();
  ctx.fillStyle = '#f07f2e';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 108, 7, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd76a';
  ctx.fill();

  // Landing gear legs and wheels.
  if (f.gearDown) {
    ctx.strokeStyle = '#3a4048';
    ctx.lineWidth = 5;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 22, 30);
      ctx.lineTo(side * 40, 74);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(side * 42, 82, 9, 13, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#22262c';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(side * 42, 82, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#c8ccd2';
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(0, -34); ctx.lineTo(0, 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, 9, 6, 9, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#22262c';
    ctx.fill();
  }
  ctx.restore();
}

// Cockpit: dashboard, lit gauges, yoke, nose and windscreen pillars.
export function drawCockpit(ctx, w, h, f, time) {
  const horizonY = h * 0.52 + f.pitch * h * 0.42;
  // Nose cone.
  ctx.beginPath();
  ctx.moveTo(w * 0.40, h);
  ctx.quadraticCurveTo(w * 0.5, horizonY + h * 0.10, w * 0.60, h);
  ctx.closePath();
  ctx.fillStyle = '#e9dfc8';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w * 0.465, h);
  ctx.quadraticCurveTo(w * 0.5, horizonY + h * 0.13, w * 0.535, h);
  ctx.closePath();
  ctx.fillStyle = '#f07f2e';
  ctx.fill();
  // Prop blur arc.
  ctx.beginPath();
  ctx.ellipse(w / 2, horizonY + h * 0.16, w * 0.16, h * 0.20, 0, 0, Math.PI * 2);
  ctx.fillStyle = f.throttle > 0.04 ? 'rgba(40,44,52,0.10)' : 'rgba(40,44,52,0.03)';
  ctx.fill();

  // Dashboard.
  const dashY = h * 0.74;
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, dashY + 26);
  ctx.quadraticCurveTo(w / 2, dashY - 34, w, dashY + 26);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fillStyle = '#232a31';
  ctx.fill();
  ctx.strokeStyle = '#3d4852';
  ctx.lineWidth = 3;
  ctx.stroke();
  // Windscreen pillars.
  ctx.fillStyle = '#1b2128';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    const x = w / 2 + side * w * 0.46;
    ctx.moveTo(x, 0);
    ctx.lineTo(x - side * w * 0.035, 0);
    ctx.lineTo(w / 2 + side * w * 0.30, dashY + 10);
    ctx.lineTo(w / 2 + side * w * 0.36, dashY + 16);
    ctx.closePath();
    ctx.fill();
  }

  const gauge = (gx, gy, r, label, frac, colour) => {
    ctx.beginPath();
    ctx.arc(gx, gy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#10151a';
    ctx.fill();
    ctx.strokeStyle = '#8fa3b0';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      ctx.beginPath();
      ctx.moveTo(gx + Math.cos(a) * r * 0.78, gy + Math.sin(a) * r * 0.78);
      ctx.lineTo(gx + Math.cos(a) * r * 0.92, gy + Math.sin(a) * r * 0.92);
      ctx.strokeStyle = i % 5 === 0 ? '#ffd76a' : '#c8d4dc';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + Math.cos(a) * r * 0.8, gy + Math.sin(a) * r * 0.8);
    ctx.strokeStyle = colour;
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(gx, gy, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#e8ecee';
    ctx.fill();
    ctx.fillStyle = '#c8d4dc';
    ctx.font = `bold ${Math.max(10, r * 0.34)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(label, gx, gy + r * 0.62);
  };
  const gr = Math.min(w, h) * 0.072;
  const gy = dashY + h * 0.105;
  gauge(w * 0.30, gy, gr, 'KNOTS', f.speed * 1.944 / 180, '#ffd76a');
  // Artificial horizon in the middle.
  const hx = w * 0.5, hy = gy;
  ctx.save();
  ctx.beginPath();
  ctx.arc(hx, hy, gr, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(hx, hy);
  ctx.rotate(-f.roll);
  ctx.fillStyle = '#4d84a8';
  ctx.fillRect(-gr, -gr * 2 + f.pitch * gr * 1.6, gr * 2, gr * 2);
  ctx.fillStyle = '#8a6a44';
  ctx.fillRect(-gr, f.pitch * gr * 1.6, gr * 2, gr * 2);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(hx, hy, gr, 0, Math.PI * 2);
  ctx.strokeStyle = '#8fa3b0';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.strokeStyle = '#ffd76a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(hx - gr * 0.55, hy); ctx.lineTo(hx - gr * 0.18, hy);
  ctx.moveTo(hx + gr * 0.18, hy); ctx.lineTo(hx + gr * 0.55, hy);
  ctx.stroke();
  gauge(w * 0.70, gy, gr, 'FEET', f.y * 3.281 / 3000, '#7ee2a8');
  gauge(w * 0.16, gy + 6, gr * 0.72, 'FUEL', f.fuel / 100, '#f07f2e');
  gauge(w * 0.84, gy + 6, gr * 0.72, 'RPM', f.throttle, '#7ec8e2');
  // Warning lamps.
  const lamp = (lx, label, on, colour) => {
    ctx.beginPath();
    ctx.arc(lx, dashY + h * 0.028, 7, 0, Math.PI * 2);
    ctx.fillStyle = on ? colour : '#39434c';
    ctx.fill();
    ctx.fillStyle = '#c8d4dc';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, lx, dashY + h * 0.028 + 22);
  };
  lamp(w * 0.42, 'GEAR', f.gearDown, '#5aff8a');
  lamp(w * 0.50, 'STALL', f.stalled && Math.sin(time * 9) > 0, '#ff5a4e');
  lamp(w * 0.58, 'FLAP', f.flaps, '#ffd76a');
  // Yoke, turning with the bank.
  ctx.save();
  ctx.translate(w / 2, h * 0.97);
  ctx.rotate(f.roll * 0.8);
  ctx.strokeStyle = '#14181d';
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.arc(0, 0, w * 0.085, Math.PI * 1.08, Math.PI * 1.92);
  ctx.stroke();
  ctx.restore();
}

export function drawScene(ctx, w, h, state) {
  const { f, mission, nextIndex, passed, time, cameraMode } = state;
  const dusk = !!mission.dusk;
  const cam = makeCamera(f, cameraMode);
  const tilt = cameraMode === 'cockpit' ? -f.roll * 0.55 : -f.roll * 0.30;
  const project = projector(cam, w, h, tilt);
  drawSky(ctx, w, h, f, dusk, project);
  drawTerrain(ctx, w, h, f, dusk, project);
  drawRunway(ctx, f, project, time);
  drawTreesAndBuildings(ctx, f, project, cam.pos);
  drawRings(ctx, f, project, nextIndex, passed, time);
  drawParcel(ctx, f, project);
  drawClouds(ctx, f, project, dusk);
  // Ground shadow, shrinking as you climb.
  const shadow = project(f.x, terrainHeight(f.x, f.z) + 0.8, f.z);
  if (shadow && f.airborne) {
    const alt = f.y - terrainHeight(f.x, f.z);
    ctx.beginPath();
    ctx.ellipse(shadow.x, shadow.y, clamp(16 * shadow.s, 4, 90), clamp(5 * shadow.s, 2, 28), 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(20,30,20,${clamp(0.4 - alt / 900, 0.05, 0.4)})`;
    ctx.fill();
  }
  if (cameraMode === 'cockpit') drawCockpit(ctx, w, h, f, time);
  else drawPlaneChase(ctx, w, h, f, time);
  return project;
}
