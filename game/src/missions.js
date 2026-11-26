// Missions — one clear job: objectives, progress and scoring.
// Three sorties with different goals: rings, parcel drops, island landings.
// The game loop calls updateMission every frame; it returns events to announce.

import { MISSIONS, RINGS, DROP_ZONES, SCORING, STRIPS } from './config.js';
import { groundHeightAt, STRIP_CENTERS } from './terrain.js';
import { radToDeg } from './random.js';

export function createMissionState(missionId) {
  const mission = MISSIONS.find((m) => m.id === missionId) || MISSIONS[0];
  return {
    mission,
    startedAt: 0, // seconds of flight time when the mission clock started
    elapsed: 0,
    score: 0,
    nextRing: 0,
    ringsPassed: 0,
    parcelsDropped: 0,
    stripsLanded: [], // strip names landed on, in order
    returnedHome: false,
    complete: false,
    completeReason: '',
    message: '',
    messageUntil: 0,
    // Guidance target for the HUD arrow: { x, y, z, label }.
    target: null,
  };
}

function dist3(ax, ay, az, bx, by, bz) {
  const dx = ax - bx;
  const dy = ay - by;
  const dz = az - bz;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function announce(state, text, now, seconds) {
  state.message = text;
  state.messageUntil = now + (seconds || 3.5);
}

function ringTarget(state) {
  const ring = RINGS[state.nextRing];
  if (!ring) return null;
  return { x: ring.x, y: ring.y, z: ring.z, label: `Ring ${state.nextRing + 1}/8` };
}

function dropTarget(state) {
  const zone = DROP_ZONES[state.parcelsDropped];
  if (!zone) return null;
  return { x: zone.x, y: zone.y, z: zone.z, label: `Kirim ke ${zone.island}` };
}

function stripTarget(state) {
  const strip = STRIP_CENTERS[state.stripsLanded.length];
  if (!strip) return null;
  return { x: strip.centerX, y: strip.padY + 40, z: strip.centerZ, label: `Mendarat: ${strip.name}` };
}

function homeTarget() {
  return { x: 40, y: 60, z: 0, label: 'Pulang: Landasan Utama' };
}

export function updateMission(state, plane, now, dt, onEvent) {
  state.elapsed += dt;
  const id = state.mission.id;

  if (id === 'ring-run') {
    state.target = ringTarget(state);
    const ring = RINGS[state.nextRing];
    if (ring) {
      const d = dist3(plane.x, plane.y, plane.z, ring.x, ring.y, ring.z);
      if (d < ring.r + 10) {
        state.nextRing++;
        state.ringsPassed++;
        state.score += SCORING.ring;
        announce(state, `RING ${state.ringsPassed}/8! +${SCORING.ring} poin`, now, 2.5);
        onEvent('ring', state.ringsPassed);
        if (state.nextRing >= RINGS.length) {
          state.complete = true;
          state.completeReason = 'Semua ring dilewati!';
          const bonus = Math.max(0, Math.round((SCORING.ringRunParSeconds - state.elapsed) * SCORING.timeBonusPerSecond));
          state.score += bonus;
          onEvent('complete', bonus);
        }
      }
    }
  }

  if (id === 'parcel-drop') {
    if (state.parcelsDropped < DROP_ZONES.length) {
      state.target = dropTarget(state);
      const zone = DROP_ZONES[state.parcelsDropped];
      const d = Math.hypot(plane.x - zone.x, plane.z - zone.z);
      if (d < zone.r && plane.y < 70 && !plane.onGround) {
        state.parcelsDropped++;
        state.score += SCORING.parcel;
        announce(state, `Paket ${state.parcelsDropped}/3 terkirim ke ${zone.island}! +${SCORING.parcel}`, now, 3);
        onEvent('parcel', state.parcelsDropped);
      }
    } else if (!state.returnedHome) {
      state.target = homeTarget();
      if (plane.landedOn && plane.landedOn.kind === 'runway') {
        state.returnedHome = true;
        state.score += SCORING.returnHomeBonus;
        state.complete = true;
        state.completeReason = 'Semua paket terkirim, pulang dengan selamat!';
        onEvent('complete', SCORING.returnHomeBonus);
      }
    }
  }

  if (id === 'island-hop') {
    if (state.stripsLanded.length < STRIPS.length) {
      state.target = stripTarget(state);
      if (plane.landedOn && plane.landedOn.kind === 'strip') {
        const name = plane.landedOn.name;
        if (!state.stripsLanded.includes(name)) {
          state.stripsLanded.push(name);
          const q = plane.landingQuality || 'rough';
          const pts = q === 'perfect' ? SCORING.landingPerfect : q === 'good' ? SCORING.landingGood : SCORING.landingRough;
          state.score += pts;
          announce(state, `Mendarat di ${name} (${q === 'perfect' ? 'SEMPURNA' : q === 'good' ? 'bagus' : 'kasar'}) +${pts}`, now, 3.5);
          onEvent('landing', name);
          // Take off again for the next strip: lift the plane back into the air.
          plane.onGround = false;
          plane.y = plane.landedOn.y + 25;
          plane.speed = Math.max(plane.speed, 42);
          plane.throttle = Math.max(plane.throttle, 0.85);
          plane.landedOn = null;
        }
      }
    } else if (!state.returnedHome) {
      state.target = homeTarget();
      if (plane.landedOn && plane.landedOn.kind === 'runway') {
        state.returnedHome = true;
        state.score += SCORING.returnHomeBonus;
        state.complete = true;
        state.completeReason = 'Semua pulau disinggahi, pulang dengan selamat!';
        onEvent('complete', SCORING.returnHomeBonus);
      }
    }
  }

  return state;
}

export function missionProgressText(state) {
  const id = state.mission.id;
  if (id === 'ring-run') return `Ring ${state.ringsPassed}/8`;
  if (id === 'parcel-drop') return `Paket ${state.parcelsDropped}/3${state.parcelsDropped >= 3 ? ' — pulang!' : ''}`;
  if (id === 'island-hop') return `Landasan ${state.stripsLanded.length}/3${state.stripsLanded.length >= 3 ? ' — pulang!' : ''}`;
  return '';
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function headingDegrees(plane) {
  return (Math.round(radToDeg(plane.heading)) + 360) % 360;
}
