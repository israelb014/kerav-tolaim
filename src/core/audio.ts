// All sound is synthesized with WebAudio at runtime (no sample files): effects, worm voice blips,
// a calm menu loop and a tense battle loop. Original compositions generated in code.
import { settings } from './save';

let ctx: AudioContext | null = null;
let master: GainNode, sfxBus: GainNode, musicBus: GainNode, comp: DynamicsCompressorNode;
let noiseBuf: AudioBuffer;

function ensure(): AudioContext | null {
  if (ctx) return ctx;
  try {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    ctx = new AC({ latencyHint: 'interactive' });
  } catch { return null; }
  const c = ctx!;
  comp = c.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
  master = c.createGain(); master.gain.value = 0.9;
  sfxBus = c.createGain(); musicBus = c.createGain();
  sfxBus.connect(comp); musicBus.connect(comp); comp.connect(master); master.connect(c.destination);
  noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  applyVolumes();
  return c;
}

export function applyVolumes() {
  if (!ctx) return;
  sfxBus.gain.value = settings.sfx * 0.9;
  musicBus.gain.value = settings.music * 0.42;
}

export function unlockAudio() {
  const c = ensure();
  if (c && c.state !== 'running') c.resume().catch(() => {});
}
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {});
});

function env(g: GainNode, t: number, a: number, peak: number, dec: number, end = 0.0001) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
  g.gain.exponentialRampToValueAtTime(end, t + a + dec);
}

function osc(type: OscillatorType, f0: number, f1: number, t: number, dur: number, vol: number, bus: AudioNode = sfxBus, a = 0.005) {
  const c = ctx!;
  const o = c.createOscillator(); const g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
  env(g, t, a, vol, dur);
  o.connect(g); g.connect(bus);
  o.start(t); o.stop(t + a + dur + 0.05);
  return o;
}

function noise(t: number, dur: number, vol: number, type: BiquadFilterType, f0: number, f1: number, q = 1, bus: AudioNode = sfxBus, a = 0.004) {
  const c = ctx!;
  const s = c.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), t + dur);
  const g = c.createGain(); env(g, t, a, vol, dur);
  s.connect(f); f.connect(g); g.connect(bus);
  s.start(t, Math.random()); s.stop(t + a + dur + 0.05);
}

const last: Record<string, number> = {};
function gate(name: string, ms: number) {
  const now = performance.now();
  if (last[name] && now - last[name] < ms) return false;
  last[name] = now; return true;
}

export const sfx = {
  click() { if (!ensure()) return; const t = ctx!.currentTime; osc('triangle', 880, 660, t, 0.06, 0.25); osc('sine', 1760, 1760, t, 0.03, 0.08); },
  hover() { if (!ensure() || !gate('hover', 50)) return; const t = ctx!.currentTime; osc('sine', 1200, 1350, t, 0.04, 0.06); },
  back() { if (!ensure()) return; const t = ctx!.currentTime; osc('triangle', 600, 380, t, 0.09, 0.22); },
  explosion(size = 1) {
    if (!ensure() || !gate('boom', 40)) return;
    const t = ctx!.currentTime; const s = Math.min(1.6, Math.max(0.4, size));
    noise(t, 0.5 + s * 0.6, 0.9 * Math.min(1, s), 'lowpass', 3200 * s, 120, 0.7);
    noise(t, 0.12, 0.5, 'bandpass', 1800, 400, 0.8);
    osc('sine', 120, 32, t, 0.5 + s * 0.4, 0.9 * Math.min(1, s));
    osc('triangle', 70, 30, t + 0.02, 0.6 + s * 0.3, 0.5);
  },
  launch() { if (!ensure()) return; const t = ctx!.currentTime; noise(t, 0.45, 0.45, 'bandpass', 600, 2400, 1.5); osc('sawtooth', 180, 90, t, 0.2, 0.12); },
  throw() { if (!ensure()) return; const t = ctx!.currentTime; noise(t, 0.22, 0.3, 'bandpass', 900, 2600, 2); },
  shotgun() { if (!ensure()) return; const t = ctx!.currentTime; noise(t, 0.28, 0.9, 'lowpass', 6000, 300, 0.5); osc('square', 140, 50, t, 0.12, 0.35); noise(t + 0.32, 0.08, 0.25, 'highpass', 3000, 2000, 1); },
  bounce() { if (!ensure() || !gate('bounce', 60)) return; const t = ctx!.currentTime; osc('triangle', 520, 300, t, 0.06, 0.18); },
  jump() { if (!ensure()) return; const t = ctx!.currentTime; osc('square', 260, 620, t, 0.14, 0.12); osc('sine', 520, 1240, t, 0.12, 0.08); },
  land() { if (!ensure() || !gate('land', 80)) return; const t = ctx!.currentTime; noise(t, 0.08, 0.25, 'lowpass', 900, 200, 1); },
  splash() {
    if (!ensure() || !gate('splash', 120)) return;
    const t = ctx!.currentTime;
    noise(t, 0.6, 0.6, 'bandpass', 2400, 500, 0.8);
    for (let i = 0; i < 5; i++) osc('sine', 600 + Math.random() * 900, 1400 + Math.random() * 600, t + 0.15 + i * 0.07, 0.05, 0.08);
  },
  tick(urgent = false) { if (!ensure()) return; const t = ctx!.currentTime; osc('square', urgent ? 1320 : 990, urgent ? 1320 : 990, t, 0.04, urgent ? 0.12 : 0.06); },
  charge(p: number) { if (!ensure() || !gate('charge', 55)) return; const t = ctx!.currentTime; osc('triangle', 200 + p * 700, 220 + p * 720, t, 0.05, 0.07); },
  select() { if (!ensure()) return; const t = ctx!.currentTime; osc('triangle', 660, 660, t, 0.05, 0.2); osc('triangle', 990, 990, t + 0.06, 0.08, 0.2); },
  crate() { if (!ensure()) return; const t = ctx!.currentTime; [523, 659, 784, 1047].forEach((f, i) => osc('triangle', f, f, t + i * 0.06, 0.12, 0.2)); },
  heal() { if (!ensure()) return; const t = ctx!.currentTime; [392, 523, 659, 784, 1047].forEach((f, i) => osc('sine', f, f * 1.01, t + i * 0.05, 0.16, 0.18)); },
  thud() { if (!ensure() || !gate('thud', 80)) return; const t = ctx!.currentTime; osc('sine', 160, 60, t, 0.15, 0.4); noise(t, 0.1, 0.2, 'lowpass', 600, 100); },
  teleport() { if (!ensure()) return; const t = ctx!.currentTime; osc('sine', 300, 2400, t, 0.35, 0.22); osc('sine', 2400, 300, t + 0.3, 0.3, 0.18); },
  rope() { if (!ensure()) return; const t = ctx!.currentTime; noise(t, 0.12, 0.3, 'highpass', 2000, 5000, 1); osc('triangle', 900, 300, t + 0.1, 0.06, 0.2); },
  punch() { if (!ensure()) return; const t = ctx!.currentTime; noise(t, 0.1, 0.7, 'lowpass', 2500, 200, 1); osc('sine', 200, 50, t, 0.18, 0.7); },
  beep() { if (!ensure()) return; const t = ctx!.currentTime; osc('square', 1800, 1800, t, 0.05, 0.12); },
  fuse() { if (!ensure() || !gate('fuse', 400)) return; const t = ctx!.currentTime; noise(t, 0.35, 0.08, 'highpass', 5000, 7000, 1); },
  jet() { if (!ensure()) return; const t = ctx!.currentTime; noise(t, 2.2, 0.35, 'bandpass', 300, 2200, 0.6, sfxBus, 0.6); },
  baa() {
    if (!ensure()) return;
    const c = ctx!; const t = c.currentTime;
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(420, t); o.frequency.linearRampToValueAtTime(380, t + 0.45);
    const lfo = c.createOscillator(); lfo.frequency.value = 22; const lg = c.createGain(); lg.gain.value = 28; lfo.connect(lg); lg.connect(o.frequency);
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 3;
    const g = c.createGain(); env(g, t, 0.03, 0.25, 0.45);
    o.connect(f); f.connect(g); g.connect(sfxBus); o.start(t); lfo.start(t); o.stop(t + 0.55); lfo.stop(t + 0.55);
  },
  // cartoon worm voice: a few gliding formant chirps, no words
  voice(kind: 'hurt' | 'happy' | 'scared' | 'go' | 'bye' = 'go', pitch = 1) {
    if (!ensure() || !gate('voice', 160)) return;
    const c = ctx!; const t = c.currentTime;
    const n = kind === 'bye' ? 3 : kind === 'happy' ? 4 : 2;
    for (let i = 0; i < n; i++) {
      const base = (kind === 'hurt' ? 520 : kind === 'scared' ? 700 : kind === 'bye' ? 480 - i * 70 : 380 + Math.random() * 220) * pitch;
      const t0 = t + i * (kind === 'scared' ? 0.07 : 0.11);
      const o = c.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(base, t0);
      o.frequency.exponentialRampToValueAtTime(base * (kind === 'hurt' ? 0.55 : kind === 'happy' ? 1.5 : 1.15), t0 + 0.1);
      const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 900 + Math.random() * 900; f1.Q.value = 5;
      const g = c.createGain(); env(g, t0, 0.01, 0.2, 0.1);
      o.connect(f1); f1.connect(g); g.connect(sfxBus); o.start(t0); o.stop(t0 + 0.16);
    }
  },
  victory() {
    if (!ensure()) return;
    const t = ctx!.currentTime;
    const notes = [523, 659, 784, 1047, 784, 1047, 1319];
    notes.forEach((f, i) => { osc('square', f, f, t + i * 0.12, 0.16, 0.09); osc('triangle', f / 2, f / 2, t + i * 0.12, 0.2, 0.18); });
    [1047, 1319, 1568].forEach((f) => osc('triangle', f, f, t + 0.9, 1.0, 0.12));
    noise(t + 0.9, 0.8, 0.15, 'highpass', 6000, 9000, 1);
  },
  turn() { if (!ensure()) return; const t = ctx!.currentTime; [784, 1047].forEach((f, i) => osc('triangle', f, f, t + i * 0.09, 0.14, 0.16)); },
};

// ---------------- music: lookahead step sequencer ----------------
type Song = { bpm: number; steps: number; play: (step: number, t: number, spb: number) => void };
let song: Song | null = null;
let songName = '';
let step = 0, nextT = 0, timer: number | null = null;

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

function note(n: number, t: number, dur: number, vol: number, type: OscillatorType = 'triangle', cutoff = 3000) {
  const c = ctx!;
  const o = c.createOscillator(); o.type = type; o.frequency.value = midi(n);
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff;
  const g = c.createGain(); env(g, t, 0.01, vol, dur);
  o.connect(f); f.connect(g); g.connect(musicBus); o.start(t); o.stop(t + dur + 0.05);
}
function pad(ns: number[], t: number, dur: number, vol: number) {
  const c = ctx!;
  for (const n of ns) for (const det of [-6, 6]) {
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = midi(n); o.detune.value = det;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(musicBus); o.start(t); o.stop(t + dur + 0.05);
  }
}
function kick(t: number, v = 0.5) { osc('sine', 140, 40, t, 0.18, v, musicBus, 0.002); }
function snare(t: number, v = 0.25) { noise(t, 0.12, v, 'bandpass', 2200, 1500, 0.7, musicBus, 0.002); }
function hat(t: number, v = 0.06) { noise(t, 0.03, v, 'highpass', 8000, 9000, 1, musicBus, 0.001); }

// Calm island loop: C major pentatonic plucks over soft pads, 92 bpm, 64 steps (16ths)
const MENU: Song = {
  bpm: 92, steps: 64,
  play(s, t, spb) {
    const chords = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]];
    const bar = Math.floor(s / 16);
    if (s % 16 === 0) { pad(chords[bar], t, spb * 16, 0.035); note(chords[bar][0] - 24, t, spb * 6, 0.16, 'sine', 600); }
    if (s % 16 === 8) note(chords[bar][0] - 24, t, spb * 4, 0.12, 'sine', 600);
    const mel = [72, -1, 76, 79, -1, 76, 74, -1, 72, -1, 69, 72, -1, 74, -1, -1];
    const m = mel[(s + bar * 3) % 16];
    if (m > 0 && (s % 2 === 0 || s % 7 === 0)) note(m + (bar === 2 ? -5 : 0), t, spb * 2.5, 0.07, 'triangle', 2400);
    if (s % 4 === 2) hat(t, 0.025);
  },
};

// Tense battle loop: A minor ostinato, 126 bpm, drums
const BATTLE: Song = {
  bpm: 126, steps: 64,
  play(s, t, spb) {
    const roots = [45, 45, 41, 43];
    const bar = Math.floor(s / 16);
    const r = roots[bar];
    const bass = [0, 0, 12, 0, 0, 12, 0, 7, 0, 0, 12, 0, 3, 0, 7, 10];
    note(r + bass[s % 16] - 12, t, spb * 0.9, 0.13, 'sawtooth', 700);
    if (s % 8 === 0 || s % 16 === 10) kick(t, 0.42);
    if (s % 8 === 4) snare(t, 0.16);
    if (s % 2 === 0) hat(t, 0.03);
    if (s % 16 === 0) pad([r + 12, r + 15, r + 19], t, spb * 16, 0.022);
    const lead = [-1, -1, 69, -1, 72, -1, 71, -1, -1, -1, 69, -1, 67, -1, 64, -1];
    const l = lead[s % 16];
    if (l > 0 && bar % 2 === 1) note(l + (r - 45), t, spb * 1.6, 0.05, 'square', 1800);
  },
};

function schedule() {
  if (!ctx || !song) return;
  const spb = 60 / song.bpm / 4;
  while (nextT < ctx.currentTime + 0.25) {
    song.play(step, nextT, spb);
    step = (step + 1) % song.steps;
    nextT += spb;
  }
}

export function playMusic(name: 'menu' | 'battle' | '') {
  if (name === songName) return;
  songName = name;
  if (!ensure()) return;
  if (timer !== null) { clearInterval(timer); timer = null; }
  // short fade between songs
  const c = ctx!;
  musicBus.gain.cancelScheduledValues(c.currentTime);
  musicBus.gain.setValueAtTime(0.0001, c.currentTime);
  musicBus.gain.linearRampToValueAtTime(settings.music * 0.42, c.currentTime + 1.2);
  song = name === 'menu' ? MENU : name === 'battle' ? BATTLE : null;
  if (!song) return;
  step = 0; nextT = c.currentTime + 0.1;
  timer = window.setInterval(schedule, 60);
}
