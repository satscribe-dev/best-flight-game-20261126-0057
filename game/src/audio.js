// Audio — one clear job: every sound is synthesized live with WebAudio.
// Engine hum follows the throttle, wind follows speed, rings chime, and a
// hard landing thuds. No audio files, no network, starts on first gesture.

export function createAudio() {
  return {
    ctx: null,
    master: null,
    engineOsc: null,
    engineGain: null,
    windGain: null,
    windSource: null,
    muted: false,
    started: false,
  };
}

export function startAudio(audio) {
  if (audio.started) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    audio.ctx = ctx;
    audio.master = ctx.createGain();
    audio.master.gain.value = 0.5;
    audio.master.connect(ctx.destination);
    // Engine: two detuned saws through a low-pass filter.
    audio.engineOsc = ctx.createOscillator();
    audio.engineOsc.type = 'sawtooth';
    audio.engineOsc.frequency.value = 55;
    const engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'sawtooth';
    engineOsc2.frequency.value = 55 * 1.01;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    audio.engineGain = ctx.createGain();
    audio.engineGain.gain.value = 0.0;
    audio.engineOsc.connect(filter);
    engineOsc2.connect(filter);
    filter.connect(audio.engineGain);
    audio.engineGain.connect(audio.master);
    audio.engineOsc.start();
    engineOsc2.start();
    audio.engineOsc2 = engineOsc2;
    // Wind: looped noise through a band-pass filter.
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const wind = ctx.createBufferSource();
    wind.buffer = buffer;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 900;
    windFilter.Q.value = 0.6;
    audio.windGain = ctx.createGain();
    audio.windGain.gain.value = 0.0;
    wind.connect(windFilter);
    windFilter.connect(audio.windGain);
    audio.windGain.connect(audio.master);
    wind.start();
    audio.windSource = wind;
    audio.started = true;
  } catch {
    audio.started = false;
  }
}

export function updateAudio(audio, plane, flying) {
  if (!audio.started || !audio.ctx) return;
  const t = audio.ctx.currentTime;
  const throttle = flying ? plane.throttle : 0;
  const speedNorm = Math.min(1, plane.speed / 90);
  audio.engineOsc.frequency.setTargetAtTime(48 + throttle * 70 + speedNorm * 12, t, 0.1);
  audio.engineOsc2.frequency.setTargetAtTime((48 + throttle * 70 + speedNorm * 12) * 1.01, t, 0.1);
  audio.engineGain.gain.setTargetAtTime(flying ? 0.05 + throttle * 0.09 : 0.0, t, 0.15);
  audio.windGain.gain.setTargetAtTime(flying ? speedNorm * speedNorm * 0.16 : 0.0, t, 0.2);
}

function blip(audio, freq, startAt, duration, type, volume) {
  if (!audio.started || !audio.ctx) return;
  const osc = audio.ctx.createOscillator();
  osc.type = type || 'sine';
  osc.frequency.value = freq;
  const gain = audio.ctx.createGain();
  gain.gain.setValueAtTime(0, audio.ctx.currentTime + startAt);
  gain.gain.linearRampToValueAtTime(volume || 0.22, audio.ctx.currentTime + startAt + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.ctx.currentTime + startAt + duration);
  osc.connect(gain);
  gain.connect(audio.master);
  osc.start(audio.ctx.currentTime + startAt);
  osc.stop(audio.ctx.currentTime + startAt + duration + 0.05);
}

export function playChime(audio) {
  blip(audio, 880, 0, 0.35, 'sine', 0.25);
  blip(audio, 1318, 0.09, 0.4, 'sine', 0.22);
}

export function playThud(audio) {
  if (!audio.started || !audio.ctx) return;
  const osc = audio.ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(90, audio.ctx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(38, audio.ctx.currentTime + 0.25);
  const gain = audio.ctx.createGain();
  gain.gain.setValueAtTime(0.5, audio.ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.ctx.currentTime + 0.3);
  osc.connect(gain);
  gain.connect(audio.master);
  osc.start();
  osc.stop(audio.ctx.currentTime + 0.35);
}

export function playClick(audio) {
  blip(audio, 660, 0, 0.08, 'square', 0.08);
}
