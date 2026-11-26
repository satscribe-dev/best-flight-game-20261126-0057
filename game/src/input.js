// Input — one clear job: keyboard + mouse into one stick.
// Arrow keys / WASD fly the plane, W/S (or Shift/Ctrl) work the throttle,
// the mouse steers when moved, and single keys toggle gear, flaps, camera,
// pause and restart. The game loop reads `readStick()` every frame.

import { clamp } from './random.js';

export function createInput() {
  return {
    keys: new Set(),
    mouseX: 0.5, // 0..1 across the screen
    mouseY: 0.5, // 0..1 down the screen
    mouseActive: false,
    mouseMovedAt: 0,
    pressed: new Set(), // keys pressed since last read (edge-triggered)
  };
}

export function attachInput(input, canvas) {
  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
    if (!event.repeat) input.pressed.add(event.code);
    input.keys.add(event.code);
  });
  window.addEventListener('keyup', (event) => {
    input.keys.delete(event.code);
  });
  window.addEventListener('blur', () => {
    input.keys.clear();
  });
  canvas.addEventListener('mousemove', (event) => {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    input.mouseY = clamp((event.clientY - rect.top) / rect.height, 0, 1);
    input.mouseActive = true;
    input.mouseMovedAt = performance.now();
  });
  canvas.addEventListener('mousedown', (event) => {
    event.preventDefault();
    input.pressed.add('MouseClick');
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
}

export function wasPressed(input, code) {
  return input.pressed.has(code);
}

export function clearPressed(input) {
  input.pressed.clear();
}

// Stick: -1..1 pitch (up positive) and roll (right positive).
// Arrows / mouse fly the plane; W/S (or Shift/Ctrl) work the throttle;
// A/D roll. The mouse only steers for a short while after moving.
export function readStick(input) {
  let pitch = 0;
  let roll = 0;
  if (input.keys.has('ArrowUp')) pitch += 1;
  if (input.keys.has('ArrowDown')) pitch -= 1;
  if (input.keys.has('ArrowLeft') || input.keys.has('KeyA')) roll -= 1;
  if (input.keys.has('ArrowRight') || input.keys.has('KeyD')) roll += 1;
  const mouseFresh = input.mouseActive && performance.now() - input.mouseMovedAt < 2500;
  if (mouseFresh && pitch === 0 && roll === 0) {
    roll = clamp((input.mouseX - 0.5) * 2.4, -1, 1);
    pitch = clamp((0.5 - input.mouseY) * 2.4, -1, 1);
  }
  // Throttle: W/S spool up/down, Shift/Ctrl as alternates, Space = air brake.
  let throttleDelta = 0;
  if (input.keys.has('KeyW') || input.keys.has('ShiftLeft') || input.keys.has('ShiftRight') || input.keys.has('KeyE')) throttleDelta += 0.9;
  if (input.keys.has('KeyS') || input.keys.has('ControlLeft') || input.keys.has('ControlRight') || input.keys.has('KeyQ')) throttleDelta -= 0.9;
  if (input.keys.has('Space')) throttleDelta -= 0.25; // air brake
  return { pitch, roll, throttleDelta };
}
