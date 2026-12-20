// The flight model: throttle, pitch, bank-to-turn, stall, fuel, damage.
// Deliberately forgiving — this is a courier plane, not a fighter — but
// speed discipline matters: slow and steep stalls, fast and steep sinks.

import { PLANE, RUNWAY, WORLD, clamp, wrapAngle } from './config.js';
import { terrainHeight, onRunway } from './world.js';

export function newFlight(mission) {
  return {
    x: 0, y: 2.2, z: RUNWAY.startZ,
    heading: 0, pitch: 0, roll: 0,
    speed: 0, throttle: 0,
    verticalSpeed: 0,
    gearDown: true, flaps: false, brakes: false,
    fuel: mission.fuel, hull: PLANE.hullMax,
    airborne: false, stalled: false, crashed: false, landed: false,
    cargoAboard: mission.dropCargo, cargoDropped: false, cargoScore: 0,
    parcel: null, // falling parcel {x,y,z,vy}
    gustPhase: Math.random() * 100,
    message: '', messageUntil: 0,
    touchdownQuality: '',
  };
}

// input: {pitch:-1..1 (pull), roll:-1..1, throttleDelta, mousePitch, mouseRoll}
export function stepFlight(f, input, dt, mission, now) {
  if (f.crashed) return;
  f.throttle = clamp(f.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  if (f.fuel <= 0) f.throttle = 0;

  const pitchInput = clamp(input.pitch + (input.mousePitch || 0), -1, 1);
  const rollInput = clamp(input.roll + (input.mouseRoll || 0), -1, 1);

  // Controls bite harder with airspeed, and barely at all on the ground roll.
  const authority = clamp(f.speed / 34, 0.12, 1);
  if (f.airborne || f.speed > PLANE.rotateSpeed * 0.8) {
    f.pitch = clamp(f.pitch + pitchInput * dt * 0.85 * authority, -PLANE.maxPitch, PLANE.maxPitch);
  }
  f.roll += (rollInput * PLANE.maxRoll - f.roll) * Math.min(1, dt * 3.2);
  if (!f.airborne) f.roll *= Math.max(0, 1 - dt * 6);

  // Bank turns the nose; more bank and more speed, tighter turn.
  if (f.airborne) {
    const turnRate = Math.tan(f.roll) * 9.81 / Math.max(24, f.speed);
    f.heading = wrapAngle(f.heading + turnRate * dt * 2.1);
  }

  // Gusty crosswind shoves the plane sideways and rocks the wings a touch.
  f.gustPhase += dt;
  const gust = Math.sin(f.gustPhase * 0.9) * mission.wind + Math.sin(f.gustPhase * 2.7) * mission.wind * 0.4;
  if (f.airborne) {
    f.x += Math.cos(f.heading) * gust * dt * 0.55;
    f.z += -Math.sin(f.heading) * gust * dt * 0.55;
    f.roll += Math.sin(f.gustPhase * 3.1) * mission.wind * dt * 0.006;
  }
  f.gust = gust;

  // Energy: engine pushes, drag and climbing bleed speed, diving gains it.
  const drag = 0.0016 * f.speed * f.speed
    + (f.gearDown ? 1.2 : 0)
    + (f.flaps ? 0.8 : 0)
    + Math.abs(f.roll) * 1.4;
  const thrust = f.throttle * 13.5;
  const gravityAlongPath = -Math.sin(f.pitch) * 9.81;
  f.speed = clamp(f.speed + (thrust - drag + gravityAlongPath) * dt, 0, PLANE.maxSpeed + 25);

  // Fuel burns with throttle; an empty tank means a glide home.
  if (f.throttle > 0 && f.fuel > 0) {
    f.fuel = Math.max(0, f.fuel - PLANE.fuelBurnPerSecond * (0.35 + f.throttle) * dt);
  }

  const groundY = Math.max(terrainHeight(f.x, f.z), onRunway(f.x, f.z) ? RUNWAY.elevation : -50);
  const liftSpeed = PLANE.stallSpeed * (f.flaps ? 0.82 : 1);
  f.stalled = f.airborne && f.speed < liftSpeed;

  if (!f.airborne) {
    // Ground roll: steer with rudder, brakes bite, rotate when fast enough.
    f.heading = wrapAngle(f.heading + rollInput * dt * clamp(f.speed / 30, 0, 1) * 0.5);
    if (f.brakes) f.speed = Math.max(0, f.speed - dt * 11);
    if (f.speed < 2 && f.throttle < 0.05) f.speed = 0;
    f.y = groundY + 2.2;
    f.verticalSpeed = 0;
    if (f.speed > PLANE.rotateSpeed && f.pitch > 0.06) {
      f.airborne = true;
      f.y = groundY + 3.4; // wheels leave the strip
      f.verticalSpeed = Math.sin(f.pitch) * f.speed;
      f.landed = false;
      say(f, 'Airborne — climb to the first gold ring', now, 3.5);
    }
  } else {
    let climb = Math.sin(f.pitch) * f.speed;
    if (f.stalled) climb -= (liftSpeed - f.speed) * 1.15 + 4; // nose drops, sink builds
    if (f.y > WORLD.ceiling) climb -= (f.y - WORLD.ceiling) * 0.05;
    f.verticalSpeed = climb;
    f.y += climb * dt;
  }

  const forward = Math.cos(f.pitch) * f.speed;
  f.x += Math.sin(f.heading) * forward * dt;
  f.z += Math.cos(f.heading) * forward * dt;
  f.x = clamp(f.x, -WORLD.size / 2, WORLD.size / 2);
  f.z = clamp(f.z, -WORLD.size / 2, WORLD.size / 2);

  // The mail parcel, once dropped, falls with a little forward throw.
  if (f.parcel) {
    const p = f.parcel;
    p.vy -= 9.81 * dt * 0.55; // parachute
    p.y += p.vy * dt;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.vx *= 1 - dt * 0.8;
    p.vz *= 1 - dt * 0.8;
    if (p.y <= terrainHeight(p.x, p.z) + 1) {
      const d = Math.hypot(p.x - WORLD.dropField.x, p.z - WORLD.dropField.z);
      f.cargoScore = d < 45 ? 300 : d < WORLD.dropField.radius ? 180 : d < 260 ? 60 : 0;
      say(f, f.cargoScore >= 300 ? 'Mail delivered — dead centre! +300'
        : f.cargoScore > 0 ? `Mail delivered +${f.cargoScore}` : 'Mail lost in the fields…', now, 4);
      f.parcel = null;
      f.cargoDropped = true;
    }
  }

  // Touchdown, scrape, or crash.
  if (f.airborne && f.y <= groundY + 2.2 && f.verticalSpeed < 1.5) {
    const sink = -f.verticalSpeed;
    const onStrip = onRunway(f.x, f.z);
    if (!f.gearDown) {
      f.hull -= 34;
      say(f, 'Belly landing! Gear was up — hull damaged', now, 4);
      settle(f, groundY);
    } else if (sink > 9 || Math.abs(f.roll) > 0.75 || f.speed > 78) {
      f.crashed = true;
      f.hull = 0;
      f.y = groundY + 1.4;
      f.touchdownQuality = 'crashed';
    } else {
      if (sink > 5.5) { f.hull -= 14; f.touchdownQuality = 'heavy'; }
      else if (sink > 3) { f.hull -= 4; f.touchdownQuality = 'firm'; }
      else f.touchdownQuality = 'greased';
      if (!onStrip) {
        f.hull -= 10;
        say(f, 'Rough field landing — hull damaged, take off again if you can', now, 4);
      } else {
        say(f, `Touchdown: ${f.touchdownQuality}. Brake with B to stop.`, now, 4);
      }
      settle(f, groundY);
    }
    if (f.hull <= 0) { f.crashed = true; f.hull = 0; }
  }
}

function settle(f, groundY) {
  f.airborne = false;
  f.landed = true;
  f.y = groundY + 2.2;
  f.pitch = Math.min(f.pitch, 0.02);
  f.verticalSpeed = 0;
}

export function dropCargo(f, now) {
  if (!f.cargoAboard || f.parcel || !f.airborne) return false;
  f.cargoAboard = false;
  f.parcel = {
    x: f.x, y: f.y - 3, z: f.z,
    vx: Math.sin(f.heading) * f.speed * 0.7,
    vz: Math.cos(f.heading) * f.speed * 0.7,
    vy: -2,
  };
  say(f, 'Mail away!', now, 2);
  return true;
}

export function say(f, text, now, seconds) {
  f.message = text;
  f.messageUntil = now + seconds;
}
