import cues from './machine.json';

// Each file contains its intro, then a phase-matched loop plus a short decoder guard.
const tracks = {
  hangar: { url: new URL('./hangar.mp3', import.meta.url), start: 60.87, end: 130.3160625 },
  combat: { url: new URL('./combat.mp3', import.meta.url), start: 65.91, end: 151.48845833333334 },
};
type Track = keyof typeof tracks;
type Voice = { source: AudioBufferSourceNode; gain: GainNode };
let bank: AudioBuffer | undefined;
let loadingBank = false, retryBankAt = 0, retryTrackAt = 0;
let wanted: Track = 'hangar';
let active: Voice | undefined;
let loading: AbortController | undefined;
let engine: Voice[] = [];
const variations: Record<string, number> = {};

async function decode(c: AudioContext, url: URL, signal?: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('Audio unavailable');
  return c.decodeAudioData(await response.arrayBuffer());
}

// Game bank: 32 kHz mono, low and high bytes of delta-coded PCM in separate planes.
// Construct at the source rate to keep every loop boundary on its original sample.
async function loadBank(c: AudioContext) {
  const response = await fetch(new URL('./machine.sfx', import.meta.url));
  if (!response.ok) throw new Error('Sound bank unavailable');
  const bytes = new Uint8Array(await response.arrayBuffer());
  const n = (bytes.length - 4) / 2;
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'SA01' || !Number.isInteger(n) ||
      Object.values(cues).some(([at, duration]) => Math.round((at + duration) * 32000) > n)) {
    throw new Error('Invalid sound bank');
  }
  const audio = c.createBuffer(1, n, 32000);
  const data = audio.getChannelData(0);
  let sample = 0;
  for (let i = 0; i < n; i++) {
    sample = (sample + bytes[4+i] + (bytes[4+n+i] << 8)) & 65535;
    data[i] = (sample << 16 >> 16) / 32768;
  }
  return audio;
}

function fadeOut(v: Voice, seconds: number) {
  const now = v.source.context.currentTime;
  v.gain.gain.setTargetAtTime(0, now, seconds / 5);
  v.source.stop(now + seconds);
  v.source.onended = () => v.gain.disconnect();
}

function loop(c: AudioContext, out: GainNode, buffer: AudioBuffer, start: number, end: number, offset: number): Voice {
  const source = c.createBufferSource(), gain = c.createGain();
  gain.gain.value = 0;
  source.buffer = buffer;
  source.loop = true;
  source.loopStart = start;
  source.loopEnd = end;
  source.connect(gain).connect(out);
  source.start(0, offset);
  return { source, gain };
}

export function selectMusic(track: Track) {
  if (wanted === track) return;
  wanted = track;
  retryTrackAt = 0;
  loading?.abort();
  loading = undefined;
  if (active) fadeOut(active, .55);
  active = undefined;
}

// Called on first gesture, scene changes and unmute. Never block game startup on audio.
export function prepare(c: AudioContext, out: GainNode) {
  if (!bank && !loadingBank && performance.now() >= retryBankAt) {
    loadingBank = true;
    loadBank(c).then(b => { bank = b; })
      .catch(() => { retryBankAt = performance.now() + 30000; })
      .finally(() => { loadingBank = false; });
  }
  if (active || loading || performance.now() < retryTrackAt) return;
  const track = tracks[wanted], request = loading = new AbortController();
  decode(c, track.url, request.signal).then(buffer => {
    if (request.signal.aborted || buffer.duration < track.end) return;
    active = loop(c, out, buffer, track.start, track.end, 0);
    active.gain.gain.setTargetAtTime(.36, c.currentTime, .18);
  }).catch(() => { /* Offline or scene changed during fetch. */ }).finally(() => {
    if (request !== loading) return;
    loading = undefined;
    if (!active) retryTrackAt = performance.now() + 30000;
  });
}

export function sample(c: AudioContext, out: GainNode, name: string, pitch: number) {
  if (!bank) return 0;
  let key = name;
  if (name === 'shot' || name === 'hitHull' || name === 'hitShield') {
    const i = variations[name] ?? 0;
    key += i;
    variations[name] = (i + 1) % 3;
  }
  const clip = cues[key as keyof typeof cues];
  if (!clip) return 0;
  const [start, duration] = clip;
  const source = c.createBufferSource();
  source.buffer = bank;
  source.playbackRate.value = pitch;
  source.connect(out);
  source.start(0, start, duration);
  return duration / pitch;
}

let lastPower = -1.5;
export function drive(c: AudioContext, out: GainNode, power: number) {
  if (!bank) return;
  if (!engine.length) {
    engine = [cues.cruise, cues.throttle].map(([at, length]) => loop(c, out, bank!, at, at + length, at));
  }
  if (Math.abs(power - lastPower) < .025) return;
  lastPower = power;
  // Crossfade the two ion streams at fixed pitch so throttle never revs.
  const boost = Math.max(0, power);
  engine[0].gain.gain.setTargetAtTime((1 - boost) * (power < 0 ? .24 : .47), c.currentTime, .13);
  engine[1].gain.gain.setTargetAtTime(boost * .55, c.currentTime, .12);
}

export function stopEngine() {
  for (const v of engine) fadeOut(v, .22);
  engine = [];
  lastPower = -1.5;
}
