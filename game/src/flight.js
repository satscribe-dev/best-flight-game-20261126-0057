// Flight model — one clear job: how the courier plane moves.
// Arcade physics with real trade-offs: throttle sets target speed, banking
// turns the nose, pitch trades speed for altitude, slow flight stalls, and
// the ground only forgives a slow, straight, gear-down arrival.

import { WORLD, RUNWAY } from './config.js';
import { groundHeightAt, landingPadAt } from './terrain.js';
import { clamp, degToRad } from './random.js';

export function createPlane() {
  return {
    // Position (m) and attitude (rad). Heading 0 = north (-z), 90 deg = east.
    x: RUNWAY.centerX - 170,
    y: 8,
    z: RUNWAY.centerZ,
    heading: degToRad(90),
    pitch: 0,
    roll: 0,
    speed: 0, // m/s along the nose
    verticalSpeed: 0,
    throttle: 0,
    gearDown: true,
    flapsDown: false,
    fuel: WORLD.fuelCapacity,
    hull: WORLD.hullMax,
    onGround: true,
    hasFlown: false, // set once the plane is airborne; a parked plane is not "landed"
    stalled: false,
    propellerAngle: 0,
    distanceFlown: 0,
    crashedReason: null,
    landedOn: null,
    landingQuality: null, // 'perfect' | 'good' | 'rough' | null
  };
}

export function planeForward(plane) {
  const cp = Math.cos(plane.pitch);
  return {
    x: Math.sin(plane.heading) * cp,
    y: Math.sin(plane.pitch),
    z: -Math.cos(plane.heading) * cp,
  };
}

export function planeRight(plane) {
  return {
    x: Math.cos(plane.heading),
    y: 0,
    z: Math.sin(plane.heading),
  };
}

// One physics step. `input` is { pitch: -1..1, roll: -1..1, throttleDelta }.
// Returns an event string ('crash' | 'landed' | null) for the game to react to.
export function stepFlight(plane, input, dt) {
  if (plane.crashedReason) return 'crash';

  // Throttle: out of fuel means the engine is dead and the plane glides.
  plane.throttle = clamp(plane.throttle + input.throttleDelta * dt, 0, 1);
  if (plane.fuel <= 0) plane.throttle = 0;
  plane.fuel = Math.max(0, plane.fuel - plane.throttle * WORLD.fuelBurnPerSecond * dt);

  const stallSpeed = plane.flapsDown ? WORLD.stallSpeedFlaps : WORLD.stallSpeedClean;
  plane.stalled = plane.speed < stallSpeed && !plane.onGround;

  // Roll: banking turns the nose; the turn rate grows with bank and speed.
  const targetRoll = clamp(input.roll, -1, 1) * 0.9;
  plane.roll += (targetRoll - plane.roll) * Math.min(1, dt * 3.2);
  const turnRate = -Math.sin(plane.roll) * clamp(plane.speed / 45, 0, 1.6) * 0.55;
  plane.heading += turnRate * dt;

  // Pitch: the stick pitches the nose; a stalled wing drops it instead.
  const targetPitch = clamp(input.pitch, -1, 1) * 0.42;
  if (plane.stalled) {
    plane.pitch += (-0.28 - plane.pitch) * Math.min(1, dt * 1.4);
  } else {
    plane.pitch += (targetPitch - plane.pitch) * Math.min(1, dt * 2.6);
  }
  if (plane.onGround) plane.pitch = Math.max(0, plane.pitch);

  // Speed chases the throttle's target; drag grows with speed squared.
  const targetSpeed = plane.throttle * WORLD.maxSpeed;
  const drag = 0.018 * plane.speed * plane.speed * 0.02 + 0.12;
  let accel = (targetSpeed - plane.speed) * 0.35 - drag;
  if (!plane.onGround && plane.pitch > 0.05) accel -= Math.sin(plane.pitch) * 9.8 * 0.55;
  if (!plane.onGround && plane.pitch < -0.05) accel -= Math.sin(plane.pitch) * 9.8 * 0.35;
  plane.speed = Math.max(0, plane.speed + accel * dt);

  const fwd = planeForward(plane);
  const climb = plane.onGround ? 0 : fwd.y * plane.speed;
  // A stalled plane sinks fast; a slow clean plane settles gently.
  const sink = plane.stalled ? 14 : plane.speed < stallSpeed * 0.8 ? 2.5 : 0;
  plane.verticalSpeed = climb - sink;

  plane.x += fwd.x * plane.speed * dt;
  plane.y += plane.verticalSpeed * dt;
  plane.z += fwd.z * plane.speed * dt;
  plane.distanceFlown += plane.speed * dt;
  plane.propellerAngle += (4 + plane.throttle * 46) * dt;

  // World edge: turn the plane gently back instead of a hard wall.
  const edge = 2050;
  if (Math.abs(plane.x) > edge || Math.abs(plane.z) > edge) {
    const backToCenter = Math.atan2(-plane.x, -plane.z);
    let d = backToCenter - plane.heading;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    plane.heading += clamp(d, -1, 1) * dt * 0.8;
  }

  // Ground contact.
  const ground = groundHeightAt(plane.x, plane.z);
  const gearHeight = plane.gearDown ? 1.6 : 1.1;
  if (plane.y <= ground + gearHeight) {
    plane.y = ground + gearHeight;
    const pad = landingPadAt(plane.x, plane.z);
    const impact = Math.abs(plane.verticalSpeed);
    const aligned = pad ? Math.abs(angleDiffDeg(plane.heading, pad.headingDegrees)) : 999;
    const slowEnough = plane.speed <= WORLD.maxLandingSpeed;
    if (plane.onGround) {
      // Rolling out: friction bleeds speed, steering follows the stick.
      // Fast + pitched nose lifts off right here — no need to wait for the
      // climb to break ground contact first. Rotate only ABOVE stall speed:
      // lifting off slower means an instant stall and a slam back down.
      if (plane.speed > stallSpeed * 1.05 && plane.pitch > 0.06) {
        plane.onGround = false;
        plane.hasFlown = true;
        return null;
      }
      plane.speed = Math.max(0, plane.speed - 14 * dt);
      plane.verticalSpeed = 0;
      if (plane.speed < 2 && pad && plane.hasFlown) {
        plane.landedOn = pad;
        plane.landingQuality = landingQuality(impact, aligned, plane.gearDown);
        return 'landed';
      }
      return null;
    }
    if (pad && slowEnough && impact <= 4.5 && plane.gearDown && aligned <= 28) {
      plane.onGround = true;
      plane.verticalSpeed = 0;
      plane.pitch = 0;
      plane.roll *= 0.4;
      plane.landedOn = pad;
      plane.landingQuality = landingQuality(impact, aligned, true);
      return 'landed';
    }
    // Anything else touching the ground is a crash (or a hard scrape).
    const damage = Math.round(impact * 9 + Math.max(0, plane.speed - 25) * 1.2);
    plane.hull -= damage;
    if (plane.hull <= 0 || impact > 9 || !pad) {
      plane.crashedReason = ground < 0.5
        ? 'Mendarat darurat di laut — pesawat tenggelam.'
        : !pad
          ? 'Menabrak daratan di luar landasan.'
          : impact > 9
            ? 'Pendaratan terlalu keras — pesawat hancur.'
            : 'Mendarat tanpa roda / terlalu cepat.';
      return 'crash';
    }
    // Survived a scrape: bounce back up, damaged.
    plane.y = ground + gearHeight + 2;
    plane.verticalSpeed = 3;
    plane.speed *= 0.7;
    return null;
  }

  // Water: ditching is always a crash.
  if (plane.y <= 0.6 && ground < 0.5) {
    plane.crashedReason = 'Mendarat darurat di laut — pesawat tenggelam.';
    return 'crash';
  }

  if (plane.onGround && plane.speed > stallSpeed * 1.05 && plane.pitch > 0.06) {
    plane.onGround = false; // liftoff
    plane.hasFlown = true;
  }
  return null;
}

function angleDiffDeg(headingRad, targetDeg) {
  const target = degToRad(targetDeg);
  let d = (target - headingRad) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs((d * 180) / Math.PI);
}

export function landingQuality(impact, alignedDeg, gearDown) {
  if (!gearDown) return 'rough';
  if (impact <= 1.6 && alignedDeg <= 10) return 'perfect';
  if (impact <= 3.2 && alignedDeg <= 20) return 'good';
  return 'rough';
}

export function resetPlane(plane, start) {
  const fresh = createPlane();
  Object.assign(plane, fresh, start || {});
  plane.crashedReason = null;
  plane.landedOn = null;
  plane.landingQuality = null;
}
