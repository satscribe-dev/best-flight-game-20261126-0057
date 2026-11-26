// Screenshot staging — one clear job: deterministic scene presets.
// ?shot=<name> puts the plane mid-action and starts the flight at once, so a
// screenshot is a real render of the running game, not a posed picture.
// The game still simulates normally from the preset; `hold` is just the stick
// held where a player would hold it (throttle up, nose up on takeoff).

import { degToRad } from './random.js';
import { RUNWAY } from './config.js';

export const SHOT_PRESETS = {
  // Cover: chase view on the ring 1 -> ring 2 leg, ring 2 dead ahead.
  cover: {
    mission: 'ring-run',
    plane: { x: 420, y: 130, z: -200, heading: degToRad(65), pitch: 0.03, roll: -0.08, speed: 58, throttle: 0.75, gearDown: false, onGround: false },
    missionState: { nextRing: 1, ringsPassed: 1, score: 100 },
    hold: { pitch: 0.05, roll: -0.05, throttleDelta: 0 },
    camera: 'chase',
  },
  // Takeoff: full throttle rolling down the runway, nose just lifting.
  takeoff: {
    mission: 'ring-run',
    plane: { x: RUNWAY.centerX - 150, y: 9.6, z: 0, heading: degToRad(90), pitch: 0.05, roll: 0, speed: 16, throttle: 1, gearDown: true, onGround: true },
    missionState: {},
    hold: { pitch: 0.55, roll: 0, throttleDelta: 0.9 },
    camera: 'chase',
  },
  // Cockpit: inside the cockpit on the way to ring 2, HUD fully lit.
  cockpit: {
    mission: 'ring-run',
    plane: { x: 560, y: 140, z: -180, heading: degToRad(60), pitch: -0.02, roll: 0.06, speed: 62, throttle: 0.8, gearDown: false, onGround: false },
    missionState: { nextRing: 1, ringsPassed: 1, score: 100 },
    hold: { pitch: 0, roll: 0, throttleDelta: 0 },
    camera: 'cockpit',
  },
  // Landing: final approach to Pasir Strip (heading 200), gear + flaps down.
  landing: {
    mission: 'island-hop',
    plane: { x: -1120, y: 82, z: 593, heading: degToRad(200), pitch: -0.06, roll: 0, speed: 33, throttle: 0.35, gearDown: true, flapsDown: true, onGround: false },
    missionState: { stripsLanded: ['Kelapa Strip', 'Karang Strip'] },
    hold: { pitch: -0.12, roll: 0, throttleDelta: 0 },
    camera: 'chase',
  },
  // Delivery: low over Pulau Karang, drop zone dead ahead.
  delivery: {
    mission: 'parcel-drop',
    plane: { x: 700, y: 48, z: 900, heading: degToRad(135), pitch: 0, roll: -0.15, speed: 52, throttle: 0.7, gearDown: false, onGround: false },
    missionState: { parcelsDropped: 1, score: 250 },
    hold: { pitch: 0, roll: -0.05, throttleDelta: 0 },
    camera: 'chase',
  },
  // Islands: high wide view of the archipelago, ring 3 ahead.
  islands: {
    mission: 'ring-run',
    plane: { x: -100, y: 230, z: -650, heading: degToRad(100), pitch: -0.05, roll: 0.08, speed: 66, throttle: 0.8, gearDown: false, onGround: false },
    missionState: { nextRing: 2, ringsPassed: 2, score: 200 },
    hold: { pitch: -0.05, roll: 0.05, throttleDelta: 0 },
    camera: 'chase',
  },
};

export function readShotPreset() {
  try {
    const params = new URLSearchParams(window.location.search);
    const name = params.get('shot');
    if (!name || !SHOT_PRESETS[name]) return null;
    return { name, preset: SHOT_PRESETS[name] };
  } catch {
    return null;
  }
}
