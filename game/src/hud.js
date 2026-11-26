// HUD — one clear job: everything the pilot reads, drawn big and lit.
// Altitude, speed and heading stay large and high-contrast in every mode;
// the mission panel, fuel, throttle, warnings and menus live around them.

import { COLORS, MISSIONS, RUNWAY } from './config.js';
import { missionProgressText, formatTime, headingDegrees } from './missions.js';
import { clamp } from './random.js';

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = COLORS.panelBg;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function bar(ctx, x, y, w, h, frac, color, bg) {
  ctx.fillStyle = bg || 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(0, w * clamp(frac, 0, 1)), h, 4);
  ctx.fill();
}

function bigNumber(ctx, x, y, label, value, unit, color) {
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9fb3c8';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText(label, x, y);
  ctx.fillStyle = color || COLORS.hudWhite;
  ctx.font = 'bold 44px sans-serif';
  ctx.fillText(String(value), x, y + 46);
  ctx.fillStyle = '#9fb3c8';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText(unit, x + ctx.measureText(String(value)).width + 90, y + 46);
}

// Artificial horizon: a lit disc with sky, ground and pitch ladder.
function drawArtificialHorizon(ctx, x, y, r, plane) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#3f8fd2';
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.translate(x, y);
  ctx.rotate(-plane.roll);
  const pitchPx = clamp(plane.pitch, -0.6, 0.6) * r * 1.6;
  ctx.fillStyle = '#8a6b46';
  ctx.fillRect(-r, pitchPx, r * 2, r * 2);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(-r, pitchPx - 1, r * 2, 2);
  ctx.restore();
  ctx.strokeStyle = COLORS.hudAmber;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  // Fixed wings marker in the middle.
  ctx.strokeStyle = COLORS.hudWhite;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.45, y);
  ctx.lineTo(x - r * 0.12, y);
  ctx.moveTo(x + r * 0.12, y);
  ctx.lineTo(x + r * 0.45, y);
  ctx.stroke();
  ctx.fillStyle = COLORS.hudAmber;
  ctx.beginPath();
  ctx.arc(x, y, 3, 0, Math.PI * 2);
  ctx.fill();
}

function drawCompassStrip(ctx, width, plane) {
  const y = 78;
  const centerX = width / 2;
  ctx.fillStyle = COLORS.panelBg;
  ctx.beginPath();
  ctx.roundRect(centerX - 220, y - 18, 440, 40, 8);
  ctx.fill();
  const heading = headingDegrees(plane);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(centerX - 220, y - 18, 440, 40, 8);
  ctx.clip();
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'center';
  // Labels sit on absolute 30-degree marks, so they always appear.
  const startDeg = Math.floor((heading - 90) / 15) * 15;
  for (let deg = startDeg; deg <= heading + 90; deg += 15) {
    const rel = ((deg - heading + 540) % 360) - 180;
    const px = centerX + rel * 2.4;
    const norm = ((deg % 360) + 360) % 360;
    const isCardinal = norm % 90 === 0;
    const isMajor = norm % 30 === 0;
    ctx.fillStyle = rel === 0 ? COLORS.hudAmber : '#cbd5e1';
    if (isMajor) {
      const label = isCardinal ? ['N', 'E', 'S', 'W'][(norm / 90) % 4] : String(norm);
      ctx.fillText(label, px, y + 5);
    }
    ctx.fillRect(px - 0.5, y + 12, 1, 6);
  }
  ctx.restore();
  ctx.fillStyle = COLORS.hudAmber;
  ctx.beginPath();
  ctx.moveTo(centerX, y - 22);
  ctx.lineTo(centerX - 6, y - 12);
  ctx.lineTo(centerX + 6, y - 12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = COLORS.hudWhite;
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${String(heading).padStart(3, '0')}°`, centerX, y + 38);
}

function drawTargetArrow(ctx, width, height, plane, target) {
  if (!target) return;
  const dx = target.x - plane.x;
  const dz = target.z - plane.z;
  const dist = Math.hypot(dx, dz);
  const bearing = (Math.atan2(dx, -dz) * 180) / Math.PI;
  let rel = ((bearing - headingDegrees(plane) + 540) % 360) - 180;
  const cx = width / 2;
  const cy = height * 0.42;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((rel * Math.PI) / 180);
  ctx.fillStyle = COLORS.ringGold;
  ctx.beginPath();
  ctx.moveTo(0, -46);
  ctx.lineTo(14, -18);
  ctx.lineTo(-14, -18);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = COLORS.hudWhite;
  ctx.font = 'bold 17px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${target.label} — ${Math.round(dist)} m`, cx, cy + 68);
  const altDiff = Math.round(target.y - plane.y);
  ctx.fillStyle = altDiff > 15 ? COLORS.hudAmber : COLORS.hudGreen;
  ctx.fillText(altDiff > 15 ? `▲ naik ${altDiff} m` : altDiff < -15 ? `▼ turun ${-altDiff} m` : '✓ ketinggian pas', cx, cy + 90);
}

export function drawHud(ctx, plane, missionState, gameState, width, height, now, cameraMode) {
  const cockpit = cameraMode === 'cockpit';
  const altFt = Math.max(0, Math.round((plane.y - 8) * 3.28));
  const speedKt = Math.round(plane.speed * 1.94);
  const heading = headingDegrees(plane);

  // Top-left: mission + score + timer.
  panel(ctx, 16, 16, 330, 92);
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.hudAmber;
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText(`✈ ${missionState.mission.name}`, 30, 40);
  ctx.fillStyle = COLORS.hudWhite;
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(missionProgressText(missionState), 30, 64);
  ctx.fillStyle = '#9fb3c8';
  ctx.font = '15px sans-serif';
  ctx.fillText(`Skor ${missionState.score}   •   ${formatTime(missionState.elapsed)}`, 30, 88);

  // Top-right: fuel, hull, throttle.
  panel(ctx, width - 246, 16, 230, 92);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9fb3c8';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('BAHAN BAKAR', width - 232, 36);
  bar(ctx, width - 232, 42, 200, 10, plane.fuel / 100, plane.fuel < 25 ? COLORS.hudRed : COLORS.hudGreen);
  ctx.fillText('BADAN PESAWAT', width - 232, 68);
  bar(ctx, width - 232, 74, 200, 10, plane.hull / 100, plane.hull < 35 ? COLORS.hudRed : COLORS.hudAmber);
  ctx.fillText(`THROTTLE ${Math.round(plane.throttle * 100)}%`, width - 232, 100);

  drawCompassStrip(ctx, width, plane);

  // Bottom-left: artificial horizon + big ALT/SPD/HDG — skipped in the
  // cockpit, where the dashboard panel already shows the same instruments.
  if (!cockpit) {
    const horX = 92;
    const horY = height - 92;
    drawArtificialHorizon(ctx, horX, horY, 58, plane);
    bigNumber(ctx, 180, height - 118, 'ALTITUDE', altFt, 'ft');
    bigNumber(ctx, 400, height - 118, 'SPEED', speedKt, 'kt');
    bigNumber(ctx, 620, height - 118, 'HEADING', String(heading).padStart(3, '0'), '°');
  }

  // Bottom-right: gear / flaps / camera state (dark chip for contrast).
  if (!cockpit) {
    ctx.fillStyle = COLORS.panelBg;
    ctx.beginPath();
    ctx.roundRect(width - 336, height - 116, 320, 52, 8);
    ctx.fill();
    ctx.textAlign = 'right';
    ctx.fillStyle = COLORS.hudWhite;
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(`RODA ${plane.gearDown ? 'TURUN' : 'NAIK'}   •   FLAP ${plane.flapsDown ? 'TURUN' : 'NAIK'}`, width - 24, height - 96);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '14px sans-serif';
    ctx.fillText('C = ganti kamera   •   P = jeda   •   R = ulang', width - 24, height - 72);
  }

  drawTargetArrow(ctx, width, height, plane, missionState.target);

  // Warnings, flashing.
  const warnings = [];
  if (plane.stalled) warnings.push(['STALL — DORONG HIDUNG KE BAWAH', COLORS.hudRed]);
  if (plane.fuel > 0 && plane.fuel < 25) warnings.push(['BAHAN BAKAR RENDAH', COLORS.hudRed]);
  if (plane.fuel <= 0) warnings.push(['TANGKI KOSONG — MELUNCUR!', COLORS.hudRed]);
  if (plane.y < 60 && plane.speed > 10 && !plane.onGround && plane.verticalSpeed < -6) warnings.push(['TARIK KE ATAS!', COLORS.hudAmber]);
  if (warnings.length && Math.floor(now * 2.5) % 2 === 0) {
    ctx.fillStyle = warnings[0][1];
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(warnings[0][0], width / 2, 150);
  }

  // Transient mission message.
  if (missionState.message && now < missionState.messageUntil) {
    ctx.fillStyle = COLORS.hudGreen;
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(missionState.message, width / 2, 185);
  }

  // Flight-path marker at screen centre.
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, 10, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(width / 2 - 18, height / 2);
  ctx.lineTo(width / 2 - 10, height / 2);
  ctx.moveTo(width / 2 + 10, height / 2);
  ctx.lineTo(width / 2 + 18, height / 2);
  ctx.moveTo(width / 2, height / 2 - 18);
  ctx.lineTo(width / 2, height / 2 - 10);
  ctx.stroke();
}

function menuButton(ctx, x, y, w, h, text, highlighted) {
  ctx.fillStyle = highlighted ? 'rgba(255, 185, 60, 0.9)' : 'rgba(255,255,255,0.10)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.fillStyle = highlighted ? '#1a1206' : COLORS.hudWhite;
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(text, x + w / 2, y + h / 2 + 6);
}

export function drawTitleScreen(ctx, width, height, selectedMission) {
  ctx.fillStyle = 'rgba(6, 16, 30, 0.55)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.hudWhite;
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText('NUSANTARA', width / 2, height * 0.22);
  ctx.fillStyle = COLORS.hudAmber;
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText('SKY COURIER', width / 2, height * 0.22 + 66);
  ctx.fillStyle = '#dbe7f3';
  ctx.font = '20px sans-serif';
  ctx.fillText('Kurir udara antar pulau — terbang, antar paket, mendarat mulus.', width / 2, height * 0.22 + 108);
  // Mission cards.
  const cardW = 300;
  const gap = 24;
  const totalW = cardW * 3 + gap * 2;
  let x = (width - totalW) / 2;
  const y = height * 0.42;
  MISSIONS.forEach((m, i) => {
    const selected = i === selectedMission;
    ctx.fillStyle = selected ? 'rgba(255, 185, 60, 0.16)' : 'rgba(8, 20, 36, 0.7)';
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, 150, 12);
    ctx.fill();
    ctx.strokeStyle = selected ? COLORS.hudAmber : 'rgba(255,255,255,0.2)';
    ctx.lineWidth = selected ? 3 : 1;
    ctx.stroke();
    ctx.fillStyle = COLORS.hudAmber;
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(`TEKAN ${m.key}`, x + cardW / 2, y + 30);
    ctx.fillStyle = COLORS.hudWhite;
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(m.name, x + cardW / 2, y + 62);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '14px sans-serif';
    wrapText(ctx, m.goal, x + cardW / 2, y + 88, cardW - 28, 19);
    x += cardW + gap;
  });
  ctx.fillStyle = COLORS.hudWhite;
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('KLIK UNTUK TERBANG', width / 2, height * 0.72);
  ctx.fillStyle = '#9fb3c8';
  ctx.font = '16px sans-serif';
  ctx.fillText('Mouse / ← → ↑ ↓ = kendali  •  W/S = throttle  •  G = roda  •  F = flap  •  C = kamera  •  Spasi = rem udara', width / 2, height * 0.72 + 30);
  ctx.fillText('Mendarat pelan, lurus, dan roda turun di landasan. Bahan bakar habis = meluncur sampai jatuh.', width / 2, height * 0.72 + 56);
}

function wrapText(ctx, text, cx, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, cx, yy);
      line = word;
      yy += lineHeight;
    } else {
      line = test;
    }
  }
  ctx.fillText(line, cx, yy);
}

export function drawOverlay(ctx, width, height, title, lines, accent) {
  ctx.fillStyle = 'rgba(6, 16, 30, 0.6)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = accent || COLORS.hudWhite;
  ctx.font = 'bold 52px sans-serif';
  ctx.fillText(title, width / 2, height * 0.4);
  ctx.fillStyle = '#dbe7f3';
  ctx.font = '20px sans-serif';
  let y = height * 0.4 + 44;
  for (const line of lines) {
    ctx.fillText(line, width / 2, y);
    y += 30;
  }
  ctx.fillStyle = COLORS.hudAmber;
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('Tekan R untuk terbang lagi  •  Tekan 1/2/3 untuk ganti misi', width / 2, y + 26);
}
