// Main loop — one clear job: wire everything together and run the game.
// States: title -> flying <-> paused -> crashed / landed / complete.
// Reads input, steps physics + missions, renders world + HUD, plays audio.
// Exposes window.__game for play-testing (state, plane, mission).

import { GAME_NAME, MISSIONS } from './config.js';
import { createPlane, stepFlight, resetPlane } from './flight.js';
import { createCamera, updateCamera, renderWorld } from './render.js';
import { drawHud, drawTitleScreen, drawOverlay } from './hud.js';
import { createAudio, startAudio, updateAudio, playChime, playThud, playClick } from './audio.js';
import { createInput, attachInput, readStick, wasPressed, clearPressed } from './input.js';
import { createMissionState, updateMission, formatTime } from './missions.js';
import { readShotPreset } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const game = {
  state: 'title', // title | flying | paused | crashed | landed | complete
  selectedMission: 0,
  plane: createPlane(),
  camera: createCamera(),
  missionState: createMissionState(MISSIONS[0].id),
  input: createInput(),
  audio: createAudio(),
  time: 0,
  lastFrame: 0,
  crashReason: '',
  endLines: [],
  selfTest: null,
  shotHold: null, // staged stick input for ?shot= presets (a held stick, like a player)
};

window.__game = game;

function resizeCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();
attachInput(game.input, canvas);

function startMission(index) {
  game.selectedMission = index;
  game.missionState = createMissionState(MISSIONS[index].id);
  resetPlane(game.plane);
  game.camera = createCamera();
  // Snap the chase camera behind the plane so the first frame is framed.
  game.camera.x = game.plane.x - 26;
  game.camera.y = game.plane.y + 8;
  game.camera.z = game.plane.z;
  game.camera.yaw = game.plane.heading;
  game.state = 'flying';
  game.crashReason = '';
  game.endLines = [];
  startAudio(game.audio);
  playClick(game.audio);
}

function applyShotPreset(shot) {
  const { preset } = shot;
  const missionIndex = MISSIONS.findIndex((m) => m.id === preset.mission);
  startMission(missionIndex >= 0 ? missionIndex : 0);
  Object.assign(game.plane, preset.plane);
  Object.assign(game.missionState, preset.missionState || {});
  game.shotHold = preset.hold || null;
  game.camera.mode = preset.camera || 'chase';
  // Snap camera so the staged frame is exact on the first rendered frame.
  updateCamera(game.camera, game.plane, 1);
  game.state = 'flying';
}

function onMissionEvent(kind, detail) {
  if (kind === 'ring' || kind === 'parcel') playChime(game.audio);
  if (kind === 'complete') {
    game.state = 'complete';
    const bonus = typeof detail === 'number' ? detail : 0;
    game.endLines = [
      game.missionState.completeReason,
      `Skor akhir: ${game.missionState.score}  (bonus ${bonus})`,
      `Waktu: ${formatTime(game.missionState.elapsed)}  •  Jarak terbang: ${Math.round(game.plane.distanceFlown)} m`,
      'Misi selesai — kamu kurir langit sejati.',
    ];
  }
  if (kind === 'landing') playThud(game.audio);
}

function endFlightAsCrash(reason) {
  game.state = 'crashed';
  game.crashReason = reason;
  game.endLines = [
    reason,
    `Skor: ${game.missionState.score}  •  Waktu: ${formatTime(game.missionState.elapsed)}`,
    'Pesawat rusak. Periksa bahan bakar, kecepatan, dan sudut pendaratanmu.',
  ];
  playThud(game.audio);
}

function frame(timestamp) {
  const dt = Math.min(0.05, Math.max(0.001, (timestamp - game.lastFrame) / 1000 || 0.016));
  game.lastFrame = timestamp;
  game.time += dt;
  const width = window.innerWidth;
  const height = window.innerHeight;
  const input = game.input;

  // Global keys, available in every state.
  if (wasPressed(input, 'KeyM')) {
    game.audio.muted = !game.audio.muted;
    if (game.audio.master) game.audio.master.gain.value = game.audio.muted ? 0 : 0.5;
  }
  if (wasPressed(input, 'Digit1') || wasPressed(input, 'Digit2') || wasPressed(input, 'Digit3')) {
    const index = wasPressed(input, 'Digit1') ? 0 : wasPressed(input, 'Digit2') ? 1 : 2;
    if (game.state === 'title') game.selectedMission = index;
    else startMission(index);
  }
  if (wasPressed(input, 'KeyR')) {
    if (game.state !== 'title') startMission(game.selectedMission);
  }
  if (wasPressed(input, 'KeyP') || wasPressed(input, 'Escape')) {
    if (game.state === 'flying') game.state = 'paused';
    else if (game.state === 'paused') game.state = 'flying';
  }
  if (wasPressed(input, 'KeyC')) {
    game.camera.mode = game.camera.mode === 'chase' ? 'cockpit' : 'chase';
  }
  if (wasPressed(input, 'KeyG') && game.state === 'flying') {
    game.plane.gearDown = !game.plane.gearDown;
    playClick(game.audio);
  }
  if (wasPressed(input, 'KeyF') && game.state === 'flying') {
    game.plane.flapsDown = !game.plane.flapsDown;
    playClick(game.audio);
  }

  if (game.state === 'title') {
    if (wasPressed(input, 'MouseClick') || wasPressed(input, 'Enter') || wasPressed(input, 'Space')) {
      startMission(game.selectedMission);
    }
    // Title screen flies over the archipelago: a slow orbit for the backdrop.
    const t = game.time * 0.02;
    game.plane.x = Math.sin(t) * 900;
    game.plane.z = Math.cos(t) * 900;
    game.plane.y = 260;
    game.plane.heading = t + Math.PI / 2;
    game.plane.speed = 40;
    updateCamera(game.camera, game.plane, dt);
    renderWorld(ctx, game.camera, game.plane, game.missionState, game.time, width, height);
    drawTitleScreen(ctx, width, height, game.selectedMission);
  } else if (game.state === 'paused') {
    renderWorld(ctx, game.camera, game.plane, game.missionState, game.time, width, height);
    drawHud(ctx, game.plane, game.missionState, game.state, width, height, game.time, game.camera.mode);
    drawOverlay(ctx, width, height, 'JEDA', ['Istirahat sebentar, kurir.', 'Tekan P untuk lanjut terbang.'], '#ffb703');
  } else if (game.state === 'flying') {
    const stick = game.shotHold || readStick(input);
    const event = stepFlight(game.plane, stick, dt);
    updateMission(game.missionState, game.plane, game.time, dt, onMissionEvent);
    updateCamera(game.camera, game.plane, dt);
    updateAudio(game.audio, game.plane, true);
    renderWorld(ctx, game.camera, game.plane, game.missionState, game.time, width, height);
    drawHud(ctx, game.plane, game.missionState, game.state, width, height, game.time, game.camera.mode);
    if (event === 'crash') endFlightAsCrash(game.plane.crashedReason || 'Pesawat jatuh.');
    else if (event === 'landed' && game.plane.onGround) {
      // A mission may have relaunched the plane already (island-hop strip
      // landings); only stop the flight when the plane is still on the ground.
      playThud(game.audio);
      if (game.missionState.mission.id === 'ring-run' && game.state === 'flying') {
        game.state = 'landed';
        game.endLines = [
          `Mendarat di ${game.plane.landedOn.name} (${game.plane.landingQuality}).`,
          `Skor: ${game.missionState.score} — ring ${game.missionState.ringsPassed}/8. Tekan R untuk terbang lagi.`,
        ];
      } else if (game.state === 'flying') {
        game.state = 'landed';
        game.endLines = [
          `Mendarat di ${game.plane.landedOn.name} (${game.plane.landingQuality === 'perfect' ? 'SEMPURNA' : game.plane.landingQuality}).`,
          `Skor: ${game.missionState.score}  •  Waktu: ${formatTime(game.missionState.elapsed)}`,
          'Tekan R untuk terbang lagi.',
        ];
      }
    }
  } else if (game.state === 'crashed' || game.state === 'landed' || game.state === 'complete') {
    updateCamera(game.camera, game.plane, dt);
    renderWorld(ctx, game.camera, game.plane, game.missionState, game.time, width, height);
    drawHud(ctx, game.plane, game.missionState, game.state, width, height, game.time, game.camera.mode);
    const title = game.state === 'crashed' ? 'PESAWAT JATUH' : game.state === 'complete' ? 'MISI SELESAI!' : 'MENDARAT';
    const accent = game.state === 'crashed' ? '#ff5d5d' : game.state === 'complete' ? '#8affc1' : '#ffb703';
    drawOverlay(ctx, width, height, title, game.endLines, accent);
  }

  clearPressed(input);
  requestAnimationFrame(frame);
}

// Boot: a ?shot= preset jumps straight into the staged flight.
const shot = readShotPreset();
if (shot) {
  applyShotPreset(shot);
} else {
  game.state = 'title';
}

document.title = GAME_NAME;
requestAnimationFrame(frame);
