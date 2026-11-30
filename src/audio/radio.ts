import { useSyncExternalStore } from 'react';
import { onMusicChange } from '../data/store';

/*
  ZangTi Valley Radio: one continuous stream of original sample music, synthesised live with Web Audio.
  No recordings are shipped or fetched. Pieces are original compositions in folk-like pentatonic modes,
  rotated seamlessly at bar boundaries so the stream never stops or repeats a gap.
  Tracks the admin uploads (stored in the admin's Google Drive, or the labelled local stand-in) play first,
  streamed from our own server through the same volume and analyser chain. No third-party catalogue, no ads.
*/

export interface Piece { id: string; title: string; mood: string; root: number; bpm: number; scale: number[]; feel: 6 | 8; density: number; drums: number; bells: boolean }

export const PIECES: Piece[] = [
  { id: 'baspa-dawn', title: 'Baspa Dawn', mood: 'Slow drone and flute as light reaches the river', root: 146.83, bpm: 76, scale: [0, 2, 4, 7, 9, 12, 14, 16], feel: 8, density: 0.5, drums: 0.35, bells: false },
  { id: 'kalpa-nati', title: 'Kalpa Nati Steps', mood: 'A lilting circle-dance beat on drum and flute', root: 164.81, bpm: 118, scale: [0, 2, 5, 7, 9, 10, 12, 14], feel: 6, density: 0.72, drums: 1, bells: false },
  { id: 'kailash-dusk', title: 'Kinner Kailash Dusk', mood: 'Low drone and temple bells as the peak turns pink', root: 130.81, bpm: 84, scale: [0, 3, 5, 7, 10, 12, 15], feel: 8, density: 0.38, drums: 0.5, bells: true },
];
const BARS_PER_PIECE = 24;
const LOOKAHEAD = 1.5;
const PREFS_KEY = 'zangti.radio.v1';

/** One item in the rotation: an uploaded recording or a synthesised piece. */
export interface Entry { id: string; title: string; mood: string; kind: 'upload' | 'synth'; src?: string; piece?: number }
interface UploadedTrack { id: string; title: string; artist: string; storage: 'google-drive' | 'local-standin' }

let uploads: UploadedTrack[] = [];
let catalogue: Entry[] = buildCatalogue();
function buildCatalogue(): Entry[] {
  return [
    ...uploads.map(t => ({ id: 'up-' + t.id, title: t.title, mood: (t.artist ? `${t.artist} · ` : '') + 'Uploaded to Valley Radio', kind: 'upload' as const, src: `/api/music/tracks/${t.id}/stream` })),
    ...PIECES.map((p, i) => ({ id: p.id, title: p.title, mood: p.mood, kind: 'synth' as const, piece: i })),
  ];
}
export const entryAt = (i: number): Entry => catalogue[((i % catalogue.length) + catalogue.length) % catalogue.length];

export type RadioStatus = 'idle' | 'playing' | 'paused';
export interface RadioState { status: RadioStatus; volume: number; piece: number; bar: number }

function loadVolume() {
  try { const v = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}').volume; return typeof v === 'number' && v >= 0 && v <= 1 ? v : 0.7; } catch { return 0.7; }
}

let state: RadioState = { status: 'idle', volume: loadVolume(), piece: 0, bar: 0 };
const listeners = new Set<() => void>();
const set = (patch: Partial<RadioState>) => { state = { ...state, ...patch }; listeners.forEach(l => l()); };

let ctx: AudioContext | null = null;
let master: GainNode, bus: GainNode, echo: DelayNode, noise: AudioBuffer;
let analyser: AnalyserNode | null = null;
let levelBuf: Uint8Array<ArrayBuffer> | null = null;
let droneOscs: OscillatorNode[] = [];
let droneGain: GainNode | null = null;
let audioEl: HTMLAudioElement | null = null;
let mode: 'synth' | 'upload' = 'synth';
/** Audio-clock time at which the synth hands over to an uploaded track at the end of a piece. */
let handoff = 0;
let timer = 0;
let nextTime = 0, step = 0, bar = 0, pieceIdx = 0, melodyIdx = 3, notes = 0;
let pending: { at: number; piece: number; bar: number }[] = [];
let skips = 0;
/** Index into the catalogue of what is scheduled now (state.piece follows it as the audio clock catches up). */
let cur = 0;
/** Sources scheduled ahead of time, so a skip can cancel notes that belong to the old piece. */
let voices: { start: number; end: number; nodes: AudioScheduledSourceNode[] }[] = [];
const track = (start: number, end: number, ...nodes: AudioScheduledSourceNode[]) => { voices.push({ start, end, nodes }); };
const DRONE_RATIOS = [0.5, 0.75, 0.5];

function build() {
  ctx = new AudioContext();
  master = ctx.createGain(); master.gain.value = state.volume;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3;
  master.connect(comp).connect(ctx.destination);
  bus = ctx.createGain(); bus.gain.value = 0.9; bus.connect(master);
  analyser = ctx.createAnalyser(); analyser.fftSize = 256; analyser.smoothingTimeConstant = 0.6;
  levelBuf = new Uint8Array(analyser.fftSize);
  bus.connect(analyser);

  // mountain echo: filtered feedback delay
  echo = ctx.createDelay(2); echo.delayTime.value = 0.42;
  const fb = ctx.createGain(); fb.gain.value = 0.32;
  const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 2200;
  const wet = ctx.createGain(); wet.gain.value = 0.28;
  echo.connect(tone).connect(fb).connect(echo);
  tone.connect(wet).connect(master);

  noise = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  // continuous drone on root + fifth, gently breathing
  const p = PIECES[pieceIdx];
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 0.7;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
  const lfoAmt = ctx.createGain(); lfoAmt.gain.value = 180;
  lfo.connect(lfoAmt).connect(lp.frequency); lfo.start();
  const dg = ctx.createGain(); dg.gain.value = 0.0001;
  droneGain = dg;
  droneOscs = (['sawtooth', 'sawtooth', 'triangle'] as const).map((type, i) => {
    const o = ctx!.createOscillator(); o.type = type; o.frequency.value = p.root * DRONE_RATIOS[i]; o.detune.value = [0, 4, -6][i];
    o.connect(lp); o.start(); return o;
  });
  lp.connect(dg).connect(bus);

  audioEl = new Audio();
  audioEl.preload = 'auto';
  audioEl.addEventListener('ended', () => { void next(); });
  audioEl.addEventListener('error', () => { if (mode === 'upload' && audioEl!.getAttribute('src')) void next(); });
  ctx.createMediaElementSource(audioEl).connect(bus);

  nextTime = ctx.currentTime + 0.15;
}

function flute(t: number, freq: number, dur: number, vel: number) {
  const c = ctx!;
  const o1 = c.createOscillator(); o1.type = 'sine'; o1.frequency.value = freq;
  const o2 = c.createOscillator(); o2.type = 'triangle'; o2.frequency.value = freq * 2;
  const vib = c.createOscillator(); vib.frequency.value = 5.4;
  const vibAmt = c.createGain(); vibAmt.gain.setValueAtTime(0, t); vibAmt.gain.linearRampToValueAtTime(14, t + Math.min(0.35, dur));
  vib.connect(vibAmt); vibAmt.connect(o1.detune); vibAmt.connect(o2.detune);
  const breath = c.createBufferSource(); breath.buffer = noise;
  const bf = c.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = freq * 2; bf.Q.value = 6;
  const bg = c.createGain(); bg.gain.setValueAtTime(0.0001, t); bg.gain.exponentialRampToValueAtTime(0.05 * vel, t + 0.04); bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
  breath.connect(bf).connect(bg);
  const g = c.createGain(); const h = c.createGain(); h.gain.value = 0.12;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.2 * vel, t + 0.07);
  g.gain.setTargetAtTime(0.13 * vel, t + 0.1, 0.25);
  g.gain.setTargetAtTime(0.0001, t + dur * 0.92, 0.09);
  o1.connect(g); o2.connect(h).connect(g); bg.connect(g);
  g.connect(bus); g.connect(echo);
  const end = t + dur + 0.6;
  [o1, o2, vib].forEach(o => { o.start(t); o.stop(end); });
  breath.start(t, Math.random() * 0.05); breath.stop(t + 0.25);
  track(t, end, o1, o2, vib, breath);
}

function dum(t: number, vel: number) {
  const c = ctx!;
  const o = c.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(52, t + 0.22);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.55 * vel, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
  o.connect(g).connect(bus); o.start(t); o.stop(t + 0.45);
  track(t, t + 0.45, o);
}

function ta(t: number, vel: number) {
  const c = ctx!;
  const s = c.createBufferSource(); s.buffer = noise;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1700; f.Q.value = 1.4;
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3 * vel, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
  const o = c.createOscillator(); o.frequency.setValueAtTime(340, t); o.frequency.exponentialRampToValueAtTime(240, t + 0.06);
  const og = c.createGain(); og.gain.setValueAtTime(0.12 * vel, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
  s.connect(f).connect(g).connect(bus); o.connect(og).connect(bus);
  s.start(t, Math.random() * 0.1); s.stop(t + 0.14); o.start(t); o.stop(t + 0.1);
  track(t, t + 0.14, s, o);
}

function bell(t: number, freq: number) {
  const c = ctx!;
  [1, 2.76, 5.4].forEach((r, i) => {
    const o = c.createOscillator(); o.frequency.value = freq * r;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06 / (i + 1), t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2 / (i + 1));
    o.connect(g); g.connect(bus); g.connect(echo); o.start(t); o.stop(t + 2.4);
    track(t, t + 2.4, o);
  });
}

const PATTERNS: Record<6 | 8, { dum: number[]; ta: number[] }> = {
  6: { dum: [0, 3], ta: [2, 4, 5] },
  8: { dum: [0, 5], ta: [2, 6] },
};

function scheduleStep(t: number) {
  const p = PIECES[pieceIdx];
  const stepDur = 60 / p.bpm / 2;
  const intro = bar < 2;
  const pat = PATTERNS[p.feel];
  if (!intro || p.drums >= 1) {
    if (pat.dum.includes(step)) dum(t, p.drums * (step === 0 ? 1 : 0.75));
    if (pat.ta.includes(step) && p.drums > 0.4) ta(t, p.drums * (step % 2 ? 0.55 : 0.8));
  }
  if (p.bells && step === 0 && bar % 2 === 0) bell(t, p.root * 4);

  const phraseEnd = bar % 4 === 3 && step >= p.feel - 2;
  const onBeat = p.feel === 6 ? step % 3 === 0 : step % 2 === 0;
  if (step === 0 && bar % 4 === 3) return;
  if (Math.random() < (onBeat ? p.density + 0.15 : p.density * 0.55) || (step === 0 && !intro)) {
    melodyIdx = Math.max(0, Math.min(p.scale.length - 1, melodyIdx + [-2, -1, -1, 0, 1, 1, 2][Math.floor(Math.random() * 7)]));
    if (phraseEnd) melodyIdx = Math.random() < 0.6 ? 0 : 2;
    const len = phraseEnd ? 3 : onBeat && Math.random() < 0.35 ? 2 : 1;
    flute(t, p.root * 2 * 2 ** (p.scale[melodyIdx] / 12), stepDur * len, onBeat ? 1 : 0.75);
    notes++;
  }
}

function advance() {
  const p = PIECES[pieceIdx];
  nextTime += 60 / p.bpm / 2;
  step++;
  if (step >= p.feel) {
    step = 0; bar++;
    if (bar >= BARS_PER_PIECE) {
      bar = 0; melodyIdx = 3;
      const ni = (cur + 1) % catalogue.length, n = catalogue[ni];
      if (n.kind === 'upload') { handoff = nextTime; return; }
      pieceIdx = n.piece!; cur = ni;
      const np = PIECES[pieceIdx];
      droneOscs.forEach((o, i) => o.frequency.setTargetAtTime(np.root * DRONE_RATIOS[i], nextTime, 1.2));
    }
    pending.push({ at: nextTime, piece: cur, bar });
  }
}

function tick() {
  if (!ctx || state.status !== 'playing') return;
  voices = voices.filter(v => v.end > ctx!.currentTime);
  if (mode === 'synth') {
    if (handoff) { if (ctx.currentTime >= handoff) { handoff = 0; void startEntry((cur + 1) % catalogue.length); } }
    else while (nextTime < ctx.currentTime + LOOKAHEAD && !handoff) { scheduleStep(nextTime); advance(); }
  }
  while (pending.length && pending[0].at <= ctx.currentTime) {
    const e = pending.shift()!;
    if (e.piece !== state.piece) { set({ piece: e.piece, bar: e.bar }); updateMediaSession(); }
    else if (e.bar !== state.bar) set({ bar: e.bar });
  }
}

function updateMediaSession() {
  if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
  const e = entryAt(state.piece);
  navigator.mediaSession.metadata = new MediaMetadata({ title: e.title, artist: 'ZangTi Valley Radio', album: e.kind === 'upload' ? 'Valley Radio uploads' : 'Original sample music' });
  navigator.mediaSession.playbackState = state.status === 'playing' ? 'playing' : 'paused';
}

/** Loudness of the music bus (0..1, before the volume control), for visuals that move with the stream. */
export function level(): number {
  if (!analyser || !levelBuf || state.status !== 'playing') return 0;
  analyser.getByteTimeDomainData(levelBuf);
  let sum = 0;
  for (const v of levelBuf) { const d = (v - 128) / 128; sum += d * d; }
  return Math.min(1, Math.sqrt(sum / levelBuf.length) * 4);
}

export async function play() {
  if (!ctx) {
    build();
    await startEntry(state.piece, true);
    navigator.mediaSession?.setActionHandler?.('play', () => { void play(); });
    navigator.mediaSession?.setActionHandler?.('pause', pause);
    navigator.mediaSession?.setActionHandler?.('nexttrack', () => { void next(); });
  }
  await ctx!.resume();
  if (mode === 'synth') droneGain!.gain.setTargetAtTime(0.11, ctx!.currentTime, state.status === 'idle' ? 1.5 : 0.3);
  else await audioEl!.play().catch(() => {});
  set({ status: 'playing' });
  if (!timer) timer = window.setInterval(tick, 50);
  tick();
  updateMediaSession();
}

/** Switch to catalogue entry i. Synth notes queued for the old piece are cancelled; between synth pieces the drone glides on, so there is no silence. */
async function startEntry(i: number, quiet = false) {
  const e = entryAt(i);
  cur = catalogue.indexOf(e);
  step = 0; bar = 0; melodyIdx = 3; pending = []; handoff = 0;
  if (ctx) {
    const now = ctx.currentTime;
    for (const v of voices) if (v.start > now) v.nodes.forEach(n => { try { n.stop(); } catch { /* not started */ } n.disconnect(); });
    voices = voices.filter(v => v.start <= now);
    if (e.kind === 'upload') {
      mode = 'upload';
      droneGain!.gain.setTargetAtTime(0.0001, now, 0.25);
      audioEl!.src = e.src!;
      if (!quiet && state.status === 'playing') await audioEl!.play().catch(() => {});
    } else {
      mode = 'synth';
      audioEl!.pause(); audioEl!.removeAttribute('src'); audioEl!.load();
      pieceIdx = e.piece!;
      const n = PIECES[pieceIdx];
      droneOscs.forEach((o, k) => o.frequency.setTargetAtTime(n.root * DRONE_RATIOS[k], now, 0.25));
      if (!quiet && state.status === 'playing') droneGain!.gain.setTargetAtTime(0.11, now, 0.3);
      nextTime = now + 0.05;
    }
  }
  set({ piece: cur, bar: 0 });
  updateMediaSession();
}

/** Skip to the next item in the rotation right away. */
export async function next() {
  skips++;
  await startEntry(state.piece + 1);
  await play();
}

async function refreshUploads() {
  try {
    const r = await fetch('/api/music/tracks', { credentials: 'same-origin' });
    if (!r.ok) return;
    const nextUploads = ((await r.json()).tracks ?? []) as UploadedTrack[];
    const curId = entryAt(state.piece).id;
    uploads = nextUploads;
    catalogue = buildCatalogue();
    const at = catalogue.findIndex(e => e.id === curId);
    if (!ctx || state.status === 'idle') { cur = 0; set({ piece: 0 }); }
    else if (at >= 0) { cur = at; set({ piece: at }); }
    else await startEntry(Math.min(state.piece, catalogue.length - 1));
    listeners.forEach(l => l());
  } catch { /* offline: keep the current rotation */ }
}
if (typeof window !== 'undefined') { void refreshUploads(); onMusicChange(() => { void refreshUploads(); }); }

export function useCatalogue(): Entry[] {
  return useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l); }; }, () => catalogue);
}

export function pause() {
  if (!ctx || state.status !== 'playing') return;
  audioEl?.pause();
  void ctx.suspend();
  set({ status: 'paused' });
  updateMediaSession();
}

export const toggle = () => (state.status === 'playing' ? pause() : void play());

export function setVolume(v: number) {
  const vol = Math.max(0, Math.min(1, v));
  if (ctx) master.gain.setTargetAtTime(vol, ctx.currentTime, 0.05);
  set({ volume: vol });
  try { localStorage.setItem(PREFS_KEY, JSON.stringify({ volume: vol })); } catch { /* storage full or blocked */ }
}

export function useRadio(): RadioState {
  return useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l); }; }, () => state);
}

/** Read-only probe used by the e2e tests to confirm the stream is really running. */
(window as unknown as { __zangtiRadio: () => object }).__zangtiRadio = () => ({
  status: state.status, piece: entryAt(state.piece).id, kind: entryAt(state.piece).kind, uploads: uploads.length, context: ctx?.state ?? 'none', time: ctx?.currentTime ?? 0, notes, skips,
  audioTime: audioEl?.currentTime ?? 0, audioPaused: audioEl?.paused ?? true,
  queuedAhead: ctx ? nextTime - ctx.currentTime : 0,
});
