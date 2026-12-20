// Sky Courier: Ring Run — shared tuning and mission data.
// One place for every number the flight model, renderer and HUD agree on.

export const PLANE = {
  stallSpeed: 19,        // m/s, below this the wing stops holding you up
  rotateSpeed: 26,       // m/s, gentle pull-up speed on the runway
  maxSpeed: 92,          // m/s at full throttle, clean
  cruiseThrottle: 0.62,
  maxPitch: 0.62,        // radians, about 35 degrees
  maxRoll: 1.05,         // radians, about 60 degrees of bank
  fuelCapacity: 100,     // litres, shown as a percentage
  fuelBurnPerSecond: 0.32,
  hullMax: 100,
};

export const RUNWAY = {
  halfWidth: 16,         // metres either side of the centreline
  zSouth: -520,          // threshold you start behind
  zNorth: 520,           // far threshold
  startZ: -440,
  elevation: 0,
};

export const WORLD = {
  size: 5200,            // playable square, metres across
  ceiling: 900,          // soft ceiling, the nose eases down above it
  lake: { x: 1150, z: 900, rx: 620, rz: 420 },
  town: { x: -780, z: 620 },
  dropField: { x: 420, z: -1050, radius: 130 },
};

// The ring course: a climbing left-hand circuit out over the lake,
// back across the town, then home. Each ring faces the previous one.
export const RINGS = [
  { x: 0,    y: 95,  z: 780,  r: 34, label: 'Climb-out gate' },
  { x: 520,  y: 150, z: 1150, r: 32, label: 'East turn' },
  { x: 1150, y: 185, z: 900,  r: 32, label: 'Over the lake' },
  { x: 1380, y: 230, z: 250,  r: 30, label: 'High ridge' },
  { x: 820,  y: 265, z: -420, r: 30, label: 'South-east dive' },
  { x: 420,  y: 150, z: -1050, r: 34, label: 'Cargo field gate' },
  { x: -420, y: 180, z: -980, r: 30, label: 'West return' },
  { x: -780, y: 140, z: 120,  r: 32, label: 'Town flypast' },
  { x: -260, y: 105, z: 760,  r: 34, label: 'Finals gate' },
];

export const MISSIONS = [
  {
    id: 'ring-run',
    name: '1 · Ring Run',
    brief: 'Take off, thread all 9 gold rings, then land back on the strip.',
    fuel: 100,
    wind: 2.5,
    dropCargo: false,
    timePar: 300,
  },
  {
    id: 'mail-drop',
    name: '2 · Mail Drop',
    brief: 'Thread the rings, press SPACE over the orange field to drop the mail, then land.',
    fuel: 82,
    wind: 5,
    dropCargo: true,
    timePar: 330,
  },
  {
    id: 'dusk-patrol',
    name: '3 · Dusk Patrol',
    brief: 'Low fuel, gusty crosswind, fading light. Rings, mail drop, and a tidy landing.',
    fuel: 64,
    wind: 8.5,
    dropCargo: true,
    dusk: true,
    timePar: 360,
  },
];

export const KEYS_HELP = [
  ['W / S or ↑ / ↓', 'pitch down / up (stick)'],
  ['A / D or ← / →', 'bank left / right'],
  ['Shift / Ctrl', 'throttle up / down'],
  ['Mouse hold + move', 'steer with the mouse'],
  ['G', 'landing gear up / down'],
  ['F', 'flaps'],
  ['B', 'wheel brakes (on ground)'],
  ['Space', 'drop the mail parcel'],
  ['C', 'chase / cockpit camera'],
  ['P', 'pause'],
  ['R', 'restart the sortie'],
];

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function headingDegrees(heading) {
  const deg = Math.round((heading * 180) / Math.PI) % 360;
  return (deg + 360) % 360;
}
