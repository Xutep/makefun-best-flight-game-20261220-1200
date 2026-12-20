// The island: deterministic terrain, fields, lake, town and trees.
// Everything is a pure function of position, so the world is identical
// on every load and every machine — no assets, no downloads.

import { RUNWAY, WORLD } from './config.js';

// Small integer hash -> [0,1). Stable across runs and browsers.
export function hash2(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function smoothNoise(x, z, scale) {
  const gx = x / scale;
  const gz = z / scale;
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const fx = gx - ix;
  const fz = gz - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

function distToRunway(x, z) {
  const dz = z < RUNWAY.zSouth ? RUNWAY.zSouth - z : z > RUNWAY.zNorth ? z - RUNWAY.zNorth : 0;
  return Math.hypot(Math.max(0, Math.abs(x) - RUNWAY.halfWidth), dz);
}

function lakeFactor(x, z) {
  const dx = (x - WORLD.lake.x) / WORLD.lake.rx;
  const dz = (z - WORLD.lake.z) / WORLD.lake.rz;
  return dx * dx + dz * dz; // < 1 is water
}

// Terrain height in metres. Rolling farmland, a ridge to the east,
// flattened around the airfield, dipped under the lake.
export function terrainHeight(x, z) {
  let h = smoothNoise(x, z, 900) * 70 + smoothNoise(x + 4000, z - 2000, 340) * 26;
  h += Math.max(0, (x - 900) / 900) ** 2 * 72;          // eastern ridge
  h += Math.max(0, (-z - 1500) / 900) ** 2 * 90;         // southern hills
  const edge = Math.max(Math.abs(x), Math.abs(z));
  h += Math.max(0, (edge - 2100) / 700) ** 2 * 150;     // island rim mountains
  const lake = lakeFactor(x, z);
  if (lake < 1.6) h = Math.min(h, -6 + lake * 10);
  const flat = Math.min(1, distToRunway(x, z) / 340);    // airfield apron
  const townD = Math.hypot(x - WORLD.town.x, z - WORLD.town.z);
  const townFlat = Math.min(1, Math.max(0, (townD - 170) / 260));
  return h * Math.min(flat, 0.15 + 0.85 * townFlat);
}

export function isWater(x, z) {
  return lakeFactor(x, z) < 0.92;
}

// Patchwork field colour for a terrain cell, by height and a field hash.
export function groundColour(x, z, h, dusk) {
  if (isWater(x, z)) return dusk ? '#274b63' : '#2e7fa8';
  const field = hash2(Math.floor(x / 260), Math.floor(z / 260));
  const meadow = ['#5d9c4a', '#6fae52', '#87b957', '#4c8a44', '#a9b95c', '#c2b06a'];
  let colour = meadow[Math.floor(field * meadow.length)];
  if (h > 170) colour = '#7d8a6d';
  if (h > 300) colour = '#8b8d90';
  if (h > 460) colour = '#e8eef2';
  if (distToRunway(x, z) < 60) colour = '#7fae5f';
  return colour;
}

// Trees live on a jittered grid; the renderer asks for the ones nearby.
export function treesNear(cx, cz, radius) {
  const step = 95;
  const out = [];
  const x0 = Math.floor((cx - radius) / step);
  const x1 = Math.floor((cx + radius) / step);
  const z0 = Math.floor((cz - radius) / step);
  const z1 = Math.floor((cz + radius) / step);
  for (let ix = x0; ix <= x1; ix++) {
    for (let iz = z0; iz <= z1; iz++) {
      const r = hash2(ix * 3 + 11, iz * 5 - 7);
      if (r < 0.42) continue;
      const x = ix * step + (hash2(ix, iz + 99) - 0.5) * 60;
      const z = iz * step + (hash2(ix + 77, iz) - 0.5) * 60;
      if (isWater(x, z) || distToRunway(x, z) < 90) continue;
      if (Math.hypot(x - WORLD.town.x, z - WORLD.town.z) < 200) continue;
      out.push({ x, z, y: terrainHeight(x, z), s: 0.8 + r * 0.9, pine: r > 0.72 });
    }
  }
  return out;
}

// The town: a little grid of houses with pitched roofs near the west field.
export function townHouses() {
  const houses = [];
  const roofColours = ['#b5523c', '#8c4a3a', '#c96f4a', '#6e5a4e', '#a03d31'];
  const wallColours = ['#e8dcc4', '#dcc7a8', '#f0e6d2', '#cdb894'];
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 7; col++) {
      const r = hash2(col * 13 + row, row * 29 - col);
      if (r < 0.18) continue;
      const x = WORLD.town.x + (col - 3) * 52 + (r - 0.5) * 14;
      const z = WORLD.town.z + (row - 2) * 56 + (hash2(col, row + 40) - 0.5) * 14;
      houses.push({
        x, z, y: terrainHeight(x, z),
        w: 16 + r * 10, d: 14 + hash2(col + 5, row) * 8, h: 9 + r * 7,
        roof: roofColours[Math.floor(r * roofColours.length)],
        wall: wallColours[Math.floor(hash2(row, col + 9) * wallColours.length)],
      });
    }
  }
  // The clock tower the locals navigate by.
  houses.push({
    x: WORLD.town.x + 30, z: WORLD.town.z - 10, y: terrainHeight(WORLD.town.x + 30, WORLD.town.z - 10),
    w: 13, d: 13, h: 42, roof: '#44586b', wall: '#e3d3ae', tower: true,
  });
  return houses;
}

// Hangars and the windsock pole beside the strip.
export function airfieldBuildings() {
  const spots = [
    { x: -95, z: -300, w: 46, d: 34, h: 15, roof: '#5b7183', wall: '#9db3c0' },
    { x: -95, z: -210, w: 40, d: 30, h: 13, roof: '#7a4a3a', wall: '#c4b49a' },
    { x: 90, z: 260, w: 38, d: 28, h: 12, roof: '#5b7183', wall: '#aebfae' },
    { x: 84, z: -60, w: 12, d: 12, h: 30, roof: '#33475c', wall: '#dfe6ea', tower: true },
  ];
  return spots.map((s) => ({ ...s, y: terrainHeight(s.x, s.z) }));
}

export function cloudsNear(cx, cz) {
  const step = 620;
  const out = [];
  for (let ix = Math.floor((cx - 2600) / step); ix <= Math.floor((cx + 2600) / step); ix++) {
    for (let iz = Math.floor((cz - 2600) / step); iz <= Math.floor((cz + 2600) / step); iz++) {
      const r = hash2(ix * 7 - 3, iz * 11 + 5);
      if (r < 0.35) continue;
      out.push({
        x: ix * step + (r - 0.5) * 380,
        z: iz * step + (hash2(iz, ix + 31) - 0.5) * 380,
        y: 430 + r * 190,
        s: 90 + r * 150,
      });
    }
  }
  return out;
}

export function onRunway(x, z) {
  return Math.abs(x) <= RUNWAY.halfWidth + 4 && z >= RUNWAY.zSouth && z <= RUNWAY.zNorth;
}
