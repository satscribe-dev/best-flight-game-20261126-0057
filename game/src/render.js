// Renderer — one clear job: turn the world into pixels.
// A small software 3D engine on Canvas 2D: sky, sea, terrain mesh, runway,
// rings and a polygon courier plane, all projected with one camera.
// No library, no images, no network — every pixel is drawn from code.

import { WORLD, COLORS, RUNWAY, RINGS, CAMERA, DROP_ZONES } from './config.js';
import { TERRAIN_GRID, STRIP_CENTERS, SHALLOW_CELLS } from './terrain.js';
import { planeForward, planeRight } from './flight.js';
import { mulberry32, clamp, lerp, angleLerp } from './random.js';

const SUN_DIR = { x: -0.55, y: 0.62, z: -0.55 }; // low golden-hour sun, west

// Clouds are fixed in the sky (seeded once) and drift slowly with time.
const CLOUDS = (() => {
  const rand = mulberry32(WORLD.seed + 99);
  const list = [];
  for (let i = 0; i < 16; i++) {
    list.push({
      x: (rand() - 0.5) * 3800,
      z: (rand() - 0.5) * 3800,
      y: 300 + rand() * 180,
      s: 90 + rand() * 160,
      drift: 2 + rand() * 4,
    });
  }
  return list;
})();

export function createCamera() {
  return {
    x: 0, y: 60, z: -40,
    yaw: 0, pitch: 0, roll: 0,
    mode: 'chase', // 'chase' | 'cockpit'
    focal: 600,
  };
}

// Chase camera: sit behind and above the plane, ease toward it every frame.
export function updateCamera(camera, plane, dt) {
  const fwd = planeForward(plane);
  const right = planeRight(plane);
  if (camera.mode === 'cockpit') {
    camera.x = plane.x + fwd.x * 2.2;
    camera.y = plane.y + 1.1;
    camera.z = plane.z + fwd.z * 2.2;
    camera.yaw = plane.heading;
    camera.pitch = plane.pitch;
    camera.roll = plane.roll * 0.55;
    return;
  }
  const dist = CAMERA.chaseDistance;
  const height = CAMERA.chaseHeight;
  const tx = plane.x - fwd.x * dist + right.x * 0;
  const ty = plane.y + height - fwd.y * dist;
  const tz = plane.z - fwd.z * dist;
  const k = 1 - Math.pow(1 - 0.14, dt * 60);
  camera.x = lerp(camera.x, tx, k);
  camera.y = lerp(camera.y, ty, k);
  camera.z = lerp(camera.z, tz, k);
  // Look slightly ahead of the plane, with a little of its bank for feel.
  const lookX = plane.x + fwd.x * 30;
  const lookY = plane.y + fwd.y * 30;
  const lookZ = plane.z + fwd.z * 30;
  const dx = lookX - camera.x;
  const dy = lookY - camera.y;
  const dz = lookZ - camera.z;
  const targetYaw = Math.atan2(dx, -dz);
  const targetPitch = Math.atan2(dy, Math.hypot(dx, dz));
  camera.yaw = angleLerp(camera.yaw, targetYaw, k);
  camera.pitch = lerp(camera.pitch, targetPitch, k);
  camera.roll = lerp(camera.roll, plane.roll * 0.35, k);
}

// Camera basis vectors from yaw/pitch/roll.
function cameraBasis(camera) {
  const cy = Math.cos(camera.yaw);
  const sy = Math.sin(camera.yaw);
  const cp = Math.cos(camera.pitch);
  const sp = Math.sin(camera.pitch);
  // Forward, right, up (before roll), then roll right/up around forward.
  let fwd = { x: sy * cp, y: sp, z: -cy * cp };
  let right = { x: cy, y: 0, z: sy };
  let up = {
    x: right.y * fwd.z - right.z * fwd.y,
    y: right.z * fwd.x - right.x * fwd.z,
    z: right.x * fwd.y - right.y * fwd.x,
  };
  const cr = Math.cos(camera.roll);
  const sr = Math.sin(camera.roll);
  const r2 = {
    x: right.x * cr + up.x * sr,
    y: right.y * cr + up.y * sr,
    z: right.z * cr + up.z * sr,
  };
  const u2 = {
    x: up.x * cr - right.x * sr,
    y: up.y * cr - right.y * sr,
    z: up.z * cr - right.z * sr,
  };
  return { fwd, right: r2, up: u2 };
}

export function makeProjector(camera, width, height) {
  const basis = cameraBasis(camera);
  const f = (height / 2) / Math.tan((62 * Math.PI) / 360);
  camera.focal = f;
  const cx = width / 2;
  const cy = height / 2;
  function project(x, y, z) {
    const dx = x - camera.x;
    const dy = y - camera.y;
    const dz = z - camera.z;
    const cz = dx * basis.fwd.x + dy * basis.fwd.y + dz * basis.fwd.z;
    if (cz < 0.5) return null;
    const cxm = dx * basis.right.x + dy * basis.right.y + dz * basis.right.z;
    const cym = dx * basis.up.x + dy * basis.up.y + dz * basis.up.z;
    return { x: cx + (f * cxm) / cz, y: cy - (f * cym) / cz, d: cz };
  }
  return { project, f, cx, cy, basis };
}

function shadeColor(hex, factor) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const f = clamp(factor, 0.25, 1.15);
  const to = (v) => Math.round(clamp(v * f, 0, 255));
  return `rgb(${to(r)},${to(g)},${to(b)})`;
}

function drawSky(ctx, camera, width, height, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, COLORS.skyTop);
  grad.addColorStop(0.45, COLORS.skyMid);
  grad.addColorStop(0.72, COLORS.skyHorizon);
  grad.addColorStop(1, '#c98d5f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  // Sun: a low golden disc with a soft halo, fixed in the west sky.
  const sunX = width * 0.72;
  const sunY = height * 0.30;
  const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 130);
  halo.addColorStop(0, 'rgba(255, 243, 196, 0.95)');
  halo.addColorStop(0.25, 'rgba(255, 214, 120, 0.55)');
  halo.addColorStop(1, 'rgba(255, 214, 120, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - 140, sunY - 140, 280, 280);
  ctx.fillStyle = COLORS.sunCore;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 26, 0, Math.PI * 2);
  ctx.fill();
  // Clouds drift across the sky, drawn as soft puffs at their 3D positions.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  for (const c of CLOUDS) {
    const driftX = c.x + time * c.drift;
    const cx = driftX;
    const cy = c.y;
    const cz = c.z;
    const dx = cx - camera.x;
    const dy = cy - camera.y;
    const dz = cz - camera.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > 3200) continue;
    // Project the cloud centre with the same camera as the world.
    const basis = cameraBasis(camera);
    const czm = dx * basis.fwd.x + dy * basis.fwd.y + dz * basis.fwd.z;
    if (czm < 50) continue;
    const f = (height / 2) / Math.tan((62 * Math.PI) / 360);
    const sx = width / 2 + (f * (dx * basis.right.x + dy * basis.right.y + dz * basis.right.z)) / czm;
    const sy = height / 2 - (f * (dx * basis.up.x + dy * basis.up.y + dz * basis.up.z)) / czm;
    const s = (f * c.s) / czm;
    if (sx < -s || sx > width + s || sy < -s * 0.5 || sy > height * 0.6) continue;
    ctx.beginPath();
    ctx.ellipse(sx, sy, s, s * 0.3, 0, 0, Math.PI * 2);
    ctx.ellipse(sx + s * 0.45, sy + 4, s * 0.65, s * 0.24, 0, 0, Math.PI * 2);
    ctx.ellipse(sx - s * 0.45, sy + 5, s * 0.55, s * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSea(ctx, project, camera, width, height, time) {
  // One big quad at sea level; the gradient reads as depth + sun glitter.
  const E = 2100;
  const corners = [
    project(-E, 0.4, -E), project(E, 0.4, -E),
    project(E, 0.4, E), project(-E, 0.4, E),
  ];
  if (corners.some((c) => c === null)) {
    // Camera very low: fall back to a horizon fill.
    const horizonY = height * 0.55;
    const grad = ctx.createLinearGradient(0, horizonY, 0, height);
    grad.addColorStop(0, COLORS.seaShallow);
    grad.addColorStop(1, COLORS.seaDeep);
    ctx.fillStyle = grad;
    ctx.fillRect(0, horizonY, width, height - horizonY);
    return;
  }
  const grad = ctx.createLinearGradient(0, Math.min(...corners.map((c) => c.y)), 0, height);
  grad.addColorStop(0, COLORS.seaShallow);
  grad.addColorStop(1, COLORS.seaDeep);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y);
  for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].x, corners[i].y);
  ctx.closePath();
  ctx.fill();
  // Sun glitter: a bright streak on the water toward the sun.
  const glitter = project(camera.x - 900, 0.5, camera.z - 900);
  if (glitter) {
    ctx.fillStyle = 'rgba(255, 230, 150, 0.35)';
    ctx.beginPath();
    ctx.ellipse(glitter.x, glitter.y, 130, 10, -0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Shallow tint patches hugging the islands.
  ctx.fillStyle = 'rgba(120, 220, 190, 0.18)';
  for (const c of SHALLOW_CELLS) {
    const p = project(c.cx, 0.6, c.cz);
    if (!p || p.d > 1200) continue;
    const s = (project.f * c.step) / p.d;
    ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
  }
  void time;
}

function drawTerrain(ctx, project, camera) {
  // Painter's algorithm: far cells first, near cells last. Each cell is one
  // quad (one fill) — the per-cell jitter keeps the hills from looking flat.
  const visible = [];
  for (const cell of TERRAIN_GRID) {
    const dx = cell.cx - camera.x;
    const dz = cell.cz - camera.z;
    const dist = dx * dx + dz * dz;
    if (dist > 2000 * 2000) continue;
    visible.push({ cell, dist });
  }
  visible.sort((a, b) => b.dist - a.dist);
  for (const { cell } of visible) {
    const p00 = project(cell.x0, cell.h00, cell.z0);
    const p10 = project(cell.x0 + cell.step, cell.h10, cell.z0);
    const p01 = project(cell.x0, cell.h01, cell.z0 + cell.step);
    const p11 = project(cell.x0 + cell.step, cell.h11, cell.z0 + cell.step);
    if (!p00 || !p10 || !p01 || !p11) continue;
    ctx.fillStyle = shadeColor(cell.color, cell.jitter || 1.0);
    ctx.beginPath();
    ctx.moveTo(p00.x, p00.y);
    ctx.lineTo(p10.x, p10.y);
    ctx.lineTo(p11.x, p11.y);
    ctx.lineTo(p01.x, p01.y);
    ctx.closePath();
    ctx.fill();
  }
}

function drawFlatQuad(ctx, project, points, fill, stroke) {
  const ps = points.map(([x, y, z]) => project(x, y, z));
  if (ps.some((p) => p === null)) return;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(ps[0].x, ps[0].y);
  for (let i = 1; i < ps.length; i++) ctx.lineTo(ps[i].x, ps[i].y);
  ctx.closePath();
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

function runwayCorners(cx, cz, headingDegrees, length, width, y) {
  const rad = (headingDegrees * Math.PI) / 180;
  const fx = Math.sin(rad);
  const fz = -Math.cos(rad);
  const rx = Math.cos(rad);
  const rz = Math.sin(rad);
  const hl = length / 2;
  const hw = width / 2;
  return [
    [cx - fx * hl - rx * hw, y, cz - fz * hl - rz * hw],
    [cx + fx * hl - rx * hw, y, cz + fz * hl - rz * hw],
    [cx + fx * hl + rx * hw, y, cz + fz * hl + rz * hw],
    [cx - fx * hl + rx * hw, y, cz - fz * hl + rz * hw],
  ];
}

function drawStripSegments(ctx, project, cx, cz, headingDegrees, length, width, y, fill) {
  // A long strip is drawn in short segments: a quad with a corner behind the
  // camera is skipped whole, so one long runway would vanish as soon as the
  // camera flies over its near end. Segments fail one at a time instead.
  const segments = Math.max(1, Math.ceil(length / 60));
  const segLen = length / segments;
  const rad = (headingDegrees * Math.PI) / 180;
  const fx = Math.sin(rad);
  const fz = -Math.cos(rad);
  for (let i = 0; i < segments; i++) {
    const along = -length / 2 + segLen * (i + 0.5);
    drawFlatQuad(ctx, project, runwayCorners(cx + fx * along, cz + fz * along, headingDegrees, segLen + 0.5, width, y), fill);
  }
}

function drawRunway(ctx, project, time) {
  const y = 8.25;
  drawStripSegments(ctx, project, RUNWAY.centerX, RUNWAY.centerZ, RUNWAY.headingDegrees, RUNWAY.length, RUNWAY.width, y, COLORS.runwayDark);
  // Centreline dashes.
  const rad = (RUNWAY.headingDegrees * Math.PI) / 180;
  const fx = Math.sin(rad);
  const fz = -Math.cos(rad);
  for (let d = -180; d <= 180; d += 40) {
    const cx = RUNWAY.centerX + fx * d;
    const cz = RUNWAY.centerZ + fz * d;
    drawFlatQuad(ctx, project, runwayCorners(cx, cz, RUNWAY.headingDegrees, 18, 2.2, y + 0.05), COLORS.runwayMark);
  }
  // Threshold bars at both ends.
  for (const end of [-1, 1]) {
    const cx = RUNWAY.centerX + fx * end * (RUNWAY.length / 2 - 14);
    const cz = RUNWAY.centerZ + fz * end * (RUNWAY.length / 2 - 14);
    drawFlatQuad(ctx, project, runwayCorners(cx, cz, RUNWAY.headingDegrees, 8, RUNWAY.width - 6, y + 0.05), COLORS.runwayMark);
  }
  // Windsock: pole + orange cone waving with the wind.
  const wx = RUNWAY.centerX - 40;
  const wz = RUNWAY.centerZ + 30;
  const base = project(wx, 8.2, wz);
  const top = project(wx, 8.2 + 9, wz);
  if (base && top) {
    ctx.strokeStyle = '#e8e8e8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();
    const wave = Math.sin(time * 2.2) * 3;
    const tip = project(wx + 7, 8.2 + 8.4 + wave * 0.2, wz + 2);
    if (tip) {
      ctx.fillStyle = '#ff7f2a';
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(tip.x, tip.y + 3);
      ctx.lineTo(tip.x, tip.y - 3);
      ctx.closePath();
      ctx.fill();
    }
  }
  // Hangar: a low box beside the runway.
  const hx = RUNWAY.centerX - 90;
  const hz = RUNWAY.centerZ - 55;
  const hBase = 8.2;
  drawFlatQuad(ctx, project, [[hx - 18, hBase, hz - 12], [hx + 18, hBase, hz - 12], [hx + 18, hBase, hz + 12], [hx - 18, hBase, hz + 12]], '#5b7a99');
  drawFlatQuad(ctx, project, [[hx - 18, hBase + 12, hz - 12], [hx + 18, hBase + 12, hz - 12], [hx + 18, hBase + 12, hz + 12], [hx - 18, hBase + 12, hz + 12]], '#7fa3c4');
  drawFlatQuad(ctx, project, [[hx - 18, hBase, hz - 12], [hx - 18, hBase + 12, hz - 12], [hx + 18, hBase + 12, hz - 12], [hx + 18, hBase, hz - 12]], '#46617c');
  // Short strips on the other islands.
  for (const strip of STRIP_CENTERS) {
    drawStripSegments(ctx, project, strip.centerX, strip.centerZ, strip.headingDegrees, strip.length, strip.width, strip.padY + 0.25, '#3a3f47');
    const srad = (strip.headingDegrees * Math.PI) / 180;
    const sfx = Math.sin(srad);
    const sfz = -Math.cos(srad);
    for (let d = -strip.length / 2 + 25; d <= strip.length / 2 - 25; d += 40) {
      drawFlatQuad(ctx, project, runwayCorners(strip.centerX + sfx * d, strip.centerZ + sfz * d, strip.headingDegrees, 18, 2, strip.padY + 0.3), COLORS.runwayMark);
    }
  }
}

function drawRings(ctx, project, missionState, time) {
  const missionId = missionState ? missionState.mission.id : 'ring-run';
  if (missionId === 'parcel-drop') {
    // Drop zones read as big low rings over the target islands.
    for (let i = 0; i < DROP_ZONES.length; i++) {
      const zone = DROP_ZONES[i];
      const done = missionState && i < missionState.parcelsDropped;
      const isNext = missionState && i === missionState.parcelsDropped;
      const center = project(zone.x, zone.y, zone.z);
      if (!center) continue;
      const radiusPx = (project.f * zone.r) / center.d;
      if (radiusPx < 3 || radiusPx > 900) continue;
      ctx.save();
      ctx.strokeStyle = done ? COLORS.ringPassed : COLORS.ringGold;
      ctx.globalAlpha = done ? 0.7 : 1;
      ctx.lineWidth = Math.max(3, radiusPx * 0.08);
      ctx.shadowColor = COLORS.ringGold;
      ctx.shadowBlur = isNext ? 22 : 10;
      ctx.beginPath();
      ctx.arc(center.x, center.y, radiusPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      if (isNext) {
        ctx.fillStyle = '#fff';
        ctx.font = `bold ${Math.max(13, Math.min(22, radiusPx * 0.2))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(`ZONA KIRIM — ${zone.island}`, center.x, center.y - radiusPx - 10);
      }
    }
    return;
  }
  if (missionId !== 'ring-run') return; // island-hop: the strips are the targets
  for (let i = 0; i < RINGS.length; i++) {
    const ring = RINGS[i];
    const passed = missionState && missionState.mission.id === 'ring-run' && i < missionState.nextRing;
    const isNext = missionState && missionState.mission.id === 'ring-run' && i === missionState.nextRing;
    const center = project(ring.x, ring.y, ring.z);
    if (!center) continue;
    const radiusPx = (project.f * ring.r) / center.d;
    if (radiusPx < 3 || radiusPx > 900) continue;
    const pulse = isNext ? 1 + Math.sin(time * 5) * 0.08 : 1;
    ctx.save();
    ctx.strokeStyle = passed ? COLORS.ringPassed : COLORS.ringGold;
    ctx.globalAlpha = passed ? 0.75 : 1;
    ctx.lineWidth = Math.max(3, radiusPx * 0.09 * pulse);
    ctx.shadowColor = passed ? '#7ee081' : '#ffc93c';
    ctx.shadowBlur = isNext ? 22 : 10;
    ctx.beginPath();
    ctx.arc(center.x, center.y, radiusPx * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    if (isNext) {
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${Math.max(13, Math.min(22, radiusPx * 0.22))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(8, 20, 36, 0.85)';
      ctx.lineWidth = 4;
      ctx.strokeText(`RING ${i + 1}`, center.x, center.y - radiusPx - 10);
      ctx.fillText(`RING ${i + 1}`, center.x, center.y - radiusPx - 10);
    }
  }
}

// The courier plane, built from flat-shaded polygons in local space:
// local +z = nose, +y = up, +x = right wing.
const PLANE_FACES = (() => {
  const faces = [];
  function face(points, color) {
    faces.push({ points, color });
  }
  // Fuselage: a tapered box, nose at +z.
  face([[0, 0.9, 4.6], [0.9, 0.3, 3.2], [0.9, -0.5, 3.2], [0, -0.9, 4.6]], '#e8542f'); // nose top
  face([[0, -0.9, 4.6], [0.9, -0.5, 3.2], [0.9, -0.5, -3.4], [0, -0.7, -4.2]], '#c7431f'); // belly
  face([[-0.9, 0.3, 3.2], [0.9, 0.3, 3.2], [0.9, 0.1, -3.4], [-0.9, 0.1, -3.4]], '#f2f0e6'); // top deck
  face([[0.9, 0.3, 3.2], [0.9, -0.5, 3.2], [0.9, -0.5, -3.4], [0.9, 0.1, -3.4]], '#e8542f'); // right side
  face([[-0.9, 0.3, 3.2], [-0.9, 0.1, -3.4], [-0.9, -0.5, -3.4], [-0.9, -0.5, 3.2]], '#d14a28'); // left side
  face([[0, 0.9, 4.6], [-0.9, 0.3, 3.2], [-0.9, -0.5, 3.2], [0, -0.9, 4.6]], '#e8542f'); // nose left
  // Canopy: dark glass bubble on top.
  face([[-0.55, 0.32, 2.6], [0.55, 0.32, 2.6], [0.45, 0.95, 1.2], [-0.45, 0.95, 1.2]], '#17324a');
  face([[-0.55, 0.32, 2.6], [-0.45, 0.95, 1.2], [-0.4, 0.9, 0.2], [-0.5, 0.32, 0.4]], '#1d4258');
  face([[0.55, 0.32, 2.6], [0.5, 0.32, 0.4], [0.4, 0.9, 0.2], [0.45, 0.95, 1.2]], '#1d4258');
  // Main wings (slightly swept, flat boxes).
  face([[0.8, 0.05, 1.6], [5.4, 0.05, 0.4], [5.4, 0.05, -0.9], [0.8, 0.05, -0.6]], '#f2f0e6'); // right top
  face([[-0.8, 0.05, 1.6], [-0.8, 0.05, -0.6], [-5.4, 0.05, -0.9], [-5.4, 0.05, 0.4]], '#f2f0e6'); // left top
  face([[0.8, -0.12, 1.6], [0.8, -0.12, -0.6], [5.4, -0.12, -0.9], [5.4, -0.12, 0.4]], '#d8d2bd'); // right bottom
  face([[-0.8, -0.12, 1.6], [-5.4, -0.12, 0.4], [-5.4, -0.12, -0.9], [-0.8, -0.12, -0.6]], '#d8d2bd'); // left bottom
  face([[5.4, 0.05, 0.4], [5.4, 0.05, -0.9], [5.4, -0.12, -0.9], [5.4, -0.12, 0.4]], '#e8542f'); // right tip
  face([[-5.4, 0.05, 0.4], [-5.4, -0.12, 0.4], [-5.4, -0.12, -0.9], [-5.4, 0.05, -0.9]], '#e8542f'); // left tip
  // Tail: horizontal stabilizer + vertical fin.
  face([[0.5, 0.15, -3.2], [2.2, 0.15, -3.9], [2.2, 0.15, -4.4], [0.5, 0.15, -4.0]], '#f2f0e6');
  face([[-0.5, 0.15, -3.2], [-0.5, 0.15, -4.0], [-2.2, 0.15, -4.4], [-2.2, 0.15, -3.9]], '#f2f0e6');
  face([[0, 0.1, -3.0], [0, 1.5, -3.6], [0, 1.5, -4.3], [0, 0.1, -4.2]], '#e8542f'); // fin (right)
  face([[0, 0.1, -3.0], [0, 0.1, -4.2], [0, 1.5, -4.3], [0, 1.5, -3.6]], '#d14a28'); // fin (left)
  return faces;
})();

function drawPlane(ctx, project, plane, time) {
  const fwd = planeForward(plane);
  const right = planeRight(plane);
  const up = {
    x: right.y * fwd.z - right.z * fwd.y,
    y: right.z * fwd.x - right.x * fwd.z,
    z: right.x * fwd.y - right.y * fwd.x,
  };
  // Roll the up/right vectors around the nose axis.
  const cr = Math.cos(plane.roll);
  const sr = Math.sin(plane.roll);
  const r2 = { x: right.x * cr + up.x * sr, y: right.y * cr + up.y * sr, z: right.z * cr + up.z * sr };
  const u2 = { x: up.x * cr - right.x * sr, y: up.y * cr - right.y * sr, z: up.z * cr - right.z * sr };
  function toWorld(p) {
    return {
      x: plane.x + r2.x * p[0] + u2.x * p[1] + fwd.x * p[2],
      y: plane.y + r2.y * p[0] + u2.y * p[1] + fwd.y * p[2],
      z: plane.z + r2.z * p[0] + u2.z * p[1] + fwd.z * p[2],
    };
  }
  // Project + shade each face, painter-sorted by depth.
  const drawn = [];
  for (const face of PLANE_FACES) {
    const world = face.points.map(toWorld);
    const ps = world.map((w) => project(w.x, w.y, w.z));
    if (ps.some((p) => p === null)) continue;
    const depth = ps.reduce((s, p) => s + p.d, 0) / ps.length;
    // Flat shading: face normal vs sun.
    const a = world[0];
    const b = world[1];
    const c = world[2];
    const e1 = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
    const e2 = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z };
    let n = {
      x: e1.y * e2.z - e1.z * e2.y,
      y: e1.z * e2.x - e1.x * e2.z,
      z: e1.x * e2.y - e1.y * e2.x,
    };
    const len = Math.hypot(n.x, n.y, n.z) || 1;
    n = { x: n.x / len, y: n.y / len, z: n.z / len };
    const light = 0.55 + 0.45 * Math.abs(n.x * SUN_DIR.x + n.y * SUN_DIR.y + n.z * SUN_DIR.z);
    drawn.push({ ps, color: shadeColor(face.color, light), depth });
  }
  drawn.sort((a, b) => b.depth - a.depth);
  for (const d of drawn) {
    ctx.fillStyle = d.color;
    ctx.beginPath();
    ctx.moveTo(d.ps[0].x, d.ps[0].y);
    for (let i = 1; i < d.ps.length; i++) ctx.lineTo(d.ps[i].x, d.ps[i].y);
    ctx.closePath();
    ctx.fill();
  }
  // Propeller: spinning translucent disc + two blades at the nose.
  const nose = toWorld([0, 0, 4.7]);
  const noseP = project(nose.x, nose.y, nose.z);
  if (noseP) {
    const discR = (project.f * 1.5) / noseP.d;
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = '#dfe8ee';
    ctx.beginPath();
    ctx.arc(noseP.x, noseP.y, Math.max(2, discR), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    const a = plane.propellerAngle;
    const bladeLen = Math.max(3, discR);
    ctx.strokeStyle = '#2b2f36';
    ctx.lineWidth = Math.max(2, discR * 0.12);
    for (const off of [0, Math.PI]) {
      const ang = a + off;
      ctx.beginPath();
      ctx.moveTo(noseP.x, noseP.y);
      ctx.lineTo(noseP.x + Math.cos(ang) * bladeLen, noseP.y + Math.sin(ang) * bladeLen);
      ctx.stroke();
    }
    ctx.fillStyle = '#e8542f';
    ctx.beginPath();
    ctx.arc(noseP.x, noseP.y, Math.max(2, discR * 0.14), 0, Math.PI * 2);
    ctx.fill();
  }
  // Landing gear (when down): strut from the wing down to each wheel.
  if (plane.gearDown) {
    for (const side of [-1, 1]) {
      const top = toWorld([side * 1.1, -0.12, 1.4]);
      const wheel = toWorld([side * 1.1, -0.85, 1.4]);
      const tp = project(top.x, top.y, top.z);
      const wp = project(wheel.x, wheel.y, wheel.z);
      if (tp && wp) {
        ctx.strokeStyle = '#3a3f47';
        ctx.lineWidth = Math.max(2, (project.f * 0.09) / wp.d);
        ctx.beginPath();
        ctx.moveTo(tp.x, tp.y);
        ctx.lineTo(wp.x, wp.y);
        ctx.stroke();
        ctx.fillStyle = '#22252b';
        ctx.beginPath();
        ctx.arc(wp.x, wp.y, Math.max(2, (project.f * 0.32) / wp.d), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const blink = Math.sin(time * 6) > 0;
  for (const [side, color] of [[-1, '#ff4444'], [1, '#44ff88']]) {
    const tip = toWorld([side * 5.4, 0, -0.2]);
    const tp = project(tip.x, tip.y, tip.z);
    if (tp && blink) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(tp.x, tp.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawCockpitFrame(ctx, width, height, plane) {
  // Canopy struts: slim corner posts, never covering the mission panel.
  ctx.fillStyle = '#1c2733';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(width * 0.03, 0);
  ctx.lineTo(width * 0.06, height * 0.30);
  ctx.lineTo(0, height * 0.34);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(width, 0);
  ctx.lineTo(width * 0.97, 0);
  ctx.lineTo(width * 0.94, height * 0.30);
  ctx.lineTo(width, height * 0.34);
  ctx.closePath();
  ctx.fill();
  // Dashboard panel across the bottom.
  const panelY = height * 0.78;
  const grad = ctx.createLinearGradient(0, panelY, 0, height);
  grad.addColorStop(0, '#232f3d');
  grad.addColorStop(1, '#121a24');
  ctx.fillStyle = grad;
  ctx.fillRect(0, panelY, width, height - panelY);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(0, panelY, width, 2);
  // Lit gauges: airspeed, altimeter, compass, fuel, throttle.
  const gauges = [
    { x: width * 0.18, label: 'SPD', value: Math.round(plane.speed * 1.94), unit: 'kt' },
    { x: width * 0.38, label: 'ALT', value: Math.round((plane.y - 8) * 3.28), unit: 'ft' },
    { x: width * 0.58, label: 'HDG', value: Math.round(((plane.heading * 180) / Math.PI + 360) % 360), unit: '°' },
    { x: width * 0.78, label: 'FUEL', value: Math.round(plane.fuel), unit: '%' },
  ];
  for (const g of gauges) {
    ctx.beginPath();
    ctx.arc(g.x, panelY + (height - panelY) / 2, 34, 0, Math.PI * 2);
    ctx.fillStyle = '#0a141f';
    ctx.fill();
    ctx.strokeStyle = '#8affc1';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#8affc1';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(g.value), g.x, panelY + (height - panelY) / 2 + 2);
    ctx.fillStyle = '#9fb3c8';
    ctx.font = '11px sans-serif';
    ctx.fillText(`${g.label} ${g.unit}`, g.x, panelY + (height - panelY) / 2 + 24);
  }
}

export function renderWorld(ctx, camera, plane, missionState, time, width, height) {
  const { project, f } = makeProjector(camera, width, height);
  project.f = f;
  drawSky(ctx, camera, width, height, time);
  drawSea(ctx, project, camera, width, height, time);
  drawTerrain(ctx, project, camera);
  drawRunway(ctx, project, time);
  drawRings(ctx, project, missionState, time);
  if (camera.mode === 'chase') drawPlane(ctx, project, plane, time);
  if (camera.mode === 'cockpit') drawCockpitFrame(ctx, width, height, plane);
}
