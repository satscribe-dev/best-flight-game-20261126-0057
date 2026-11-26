// Terrain — one clear job: the archipelago itself.
// A seeded heightfield (gaussian island bumps + value noise), flattened pads
// under the runway and the short strips, plus the colour of every ground cell
// so the renderer only projects and paints.

import { WORLD, ISLANDS, RUNWAY, STRIPS, COLORS } from './config.js';
import { makeNoise2D, clamp } from './random.js';

const noise = makeNoise2D(WORLD.seed + 7);
const HALF = WORLD.size / 2;

function flattenFactor(x, z, centerX, centerZ, headingDegrees, length, width, feather) {
  // Forward is (sin H, -cos H), right is (cos H, sin H) — same frame the
  // renderer uses for the runway corners, so the flat pad follows the strip.
  // The factor is 1 across the whole strip, then eases to 0 over `feather`.
  const rad = (headingDegrees * Math.PI) / 180;
  const dx = x - centerX;
  const dz = z - centerZ;
  const along = dx * Math.sin(rad) - dz * Math.cos(rad);
  const across = dx * Math.cos(rad) + dz * Math.sin(rad);
  const a = Math.max(0, Math.abs(along) - length / 2) / feather;
  const b = Math.max(0, Math.abs(across) - width / 2) / feather;
  const d = Math.max(a, b);
  if (d >= 1) return 0;
  const s = 1 - d;
  return s * s * (3 - 2 * s);
}

// Raw island height before flattening (sea floor sits at -6 m).
export function rawHeightAt(x, z) {
  let h = -6;
  for (const island of ISLANDS) {
    const dx = (x - island.x) / island.radius;
    const dz = (z - island.z) / island.radius;
    const d2 = dx * dx + dz * dz;
    if (d2 > 4) continue;
    const bump = Math.exp(-d2 * 2.2);
    const n = noise(x * 0.004 + island.x, z * 0.004 + island.z) * 0.5 + 0.5;
    const n2 = noise(x * 0.016 + 31, z * 0.016 - 17) * 0.5 + 0.5;
    // Rolling top: a second, finer noise octave breaks the gaussian plateau.
    h += island.height * bump * (0.45 + 0.7 * n) + (bump > 0.15 ? (n2 - 0.5) * 14 * bump : 0);
    if (island.peak) h += island.peak * Math.exp(-d2 * 7); // a sharp summit cone
  }
  // Gentle rolling noise between islands so the sea floor is not dead flat.
  h += noise(x * 0.002, z * 0.002) * 2.5;
  return h;
}

// Final ground height: islands flattened where aircraft land.
export function groundHeightAt(x, z) {
  let h = rawHeightAt(x, z);
  const rf = flattenFactor(x, z, RUNWAY.centerX, RUNWAY.centerZ, RUNWAY.headingDegrees, RUNWAY.length, RUNWAY.width, 60);
  if (rf > 0) h = h * (1 - rf) + 8 * rf; // runway pad sits at 8 m
  for (const strip of STRIPS) {
    const island = ISLANDS[strip.island];
    const pad = flattenFactor(x, z, island.x, island.z, strip.headingDegrees, strip.length, strip.width, 50);
    if (pad > 0) {
      const padHeight = Math.max(10, rawHeightAt(island.x, island.z) * 0.55);
      h = h * (1 - pad) + padHeight * pad;
    }
  }
  return h;
}

export function runwayPadHeight() {
  return 8;
}

export function stripCenter(strip) {
  const island = ISLANDS[strip.island];
  return { x: island.x, z: island.z, y: Math.max(10, rawHeightAt(island.x, island.z) * 0.55) };
}

// Resolve each strip's world centre once (used by render + missions).
export const STRIP_CENTERS = STRIPS.map((strip) => {
  const c = stripCenter(strip);
  return { ...strip, centerX: c.x, centerZ: c.z, padY: c.y };
});

// Is a point over a landing surface (runway or strip)? Returns the pad or null.
// A hard rectangle test: the pad is where the strip is, not where the
// flattening smoothstep happens to be strong.
export function landingPadAt(x, z) {
  function onPad(centerX, centerZ, headingDegrees, length, width) {
    const rad = (headingDegrees * Math.PI) / 180;
    const dx = x - centerX;
    const dz = z - centerZ;
    const along = dx * Math.sin(rad) - dz * Math.cos(rad);
    const across = dx * Math.cos(rad) + dz * Math.sin(rad);
    return Math.abs(along) <= length / 2 && Math.abs(across) <= width / 2;
  }
  if (onPad(RUNWAY.centerX, RUNWAY.centerZ, RUNWAY.headingDegrees, RUNWAY.length, RUNWAY.width)) {
    return { kind: 'runway', name: RUNWAY.name, y: runwayPadHeight(), headingDegrees: RUNWAY.headingDegrees };
  }
  for (const strip of STRIP_CENTERS) {
    if (onPad(strip.centerX, strip.centerZ, strip.headingDegrees, strip.length, strip.width)) {
      return { kind: 'strip', name: strip.name, y: strip.padY, headingDegrees: strip.headingDegrees };
    }
  }
  return null;
}

// Colour of a ground cell from height and slope: smooth blends between
// beach -> grass -> rock -> snow, so the island reads as one hillside.
function lerpColor(a, b, t) {
  const pa = [parseInt(a.slice(1, 3), 16), parseInt(a.slice(3, 5), 16), parseInt(a.slice(5, 7), 16)];
  const pb = [parseInt(b.slice(1, 3), 16), parseInt(b.slice(3, 5), 16), parseInt(b.slice(5, 7), 16)];
  const mix = (i) => Math.round(pa[i] + (pb[i] - pa[i]) * t);
  const hex = (v) => v.toString(16).padStart(2, '0');
  return `#${hex(mix(0))}${hex(mix(1))}${hex(mix(2))}`;
}

export function groundColor(height, slope) {
  if (height < 2.5) return COLORS.sand;
  if (slope > 0.6 && height > 20) return COLORS.rock;
  if (height < 26) return lerpColor(COLORS.sand, COLORS.grassLow, clamp((height - 2.5) / 8, 0, 1));
  if (height < 70) return lerpColor(COLORS.grassLow, COLORS.grassHigh, clamp((height - 26) / 44, 0, 1));
  if (height < 115) return lerpColor(COLORS.grassHigh, COLORS.rock, clamp((height - 70) / 45, 0, 1));
  return lerpColor(COLORS.rock, COLORS.snow, clamp((height - 115) / 25, 0, 1));
}

// Precomputed terrain mesh: grid cells with corner heights + a base colour.
// The renderer projects these each frame; nothing here changes at runtime.
export const TERRAIN_GRID = (() => {
  const cells = 80;
  const step = WORLD.size / cells;
  const grid = [];
  for (let gx = 0; gx < cells; gx++) {
    for (let gz = 0; gz < cells; gz++) {
      const x0 = -HALF + gx * step;
      const z0 = -HALF + gz * step;
      const h00 = groundHeightAt(x0, z0);
      const h10 = groundHeightAt(x0 + step, z0);
      const h01 = groundHeightAt(x0, z0 + step);
      const h11 = groundHeightAt(x0 + step, z0 + step);
      const maxH = Math.max(h00, h10, h01, h11);
      if (maxH < 0.4) continue; // open sea: the sea plane covers it
      const avgH = (h00 + h10 + h01 + h11) / 4;
      const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / step;
      // Per-cell brightness jitter breaks the flat-table look on hilltops.
      const jitter = 0.94 + (noise(x0 * 0.05 + 3, z0 * 0.05 - 7) * 0.5 + 0.5) * 0.12;
      grid.push({
        x0, z0, step,
        h00, h10, h01, h11,
        cx: x0 + step / 2, cz: z0 + step / 2,
        color: groundColor(avgH, slope),
        jitter,
        avgH,
      });
    }
  }
  return grid;
})();

// Shallow-water cells (for the sea tint) — precomputed once, not per frame.
export const SHALLOW_CELLS = TERRAIN_GRID.filter((c) => c.avgH <= 3);

// Shallow-water tint ring around islands (drawn on the sea plane).
export function shallowAt(x, z) {
  const h = rawHeightAt(x, z);
  return clamp((h + 6) / 9, 0, 1);
}
