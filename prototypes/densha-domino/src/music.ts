import type Phaser from 'phaser';
import segments from '../audio/segments.json';

type Track = keyof typeof segments;
type Position = { index: number; offset: number };
const sampleRate = 44100;
const overlap = 0.04;
const lookAhead = 3;

/** Each file includes the next 40 ms of music, including at the final wrap. */
function stream(ctx: AudioContext, track: Track, position: Position, onStart: () => void) {
  const lengths = segments[track];
  const bus = ctx.createGain();
  bus.connect(ctx.destination);
  const controller = new AbortController();
  let timer = 0;
  let started = false;
  const voices = new Map<AudioBufferSourceNode, Position & { when: number }>();

  async function schedule(index: number, offset: number, when: number) {
    const file = String(index).padStart(2, '0');
    const url = new URL(`../audio/${track}/${file}.mp3`, import.meta.url);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw Error(String(response.status));
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      if (controller.signal.aborted) return;
      const start = Math.max(when, ctx.currentTime + 0.015);
      const end = start + lengths[index] / sampleRate - offset;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      source.connect(gain).connect(bus);
      const level = track === 'title' ? 0.24 : 0.18;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(level, Math.min(end, start + (started ? overlap : 0.25)));
      gain.gain.setValueAtTime(level, end);
      gain.gain.linearRampToValueAtTime(0, end + overlap);
      voices.set(source, { index, offset, when: start });
      source.onended = () => { voices.delete(source); source.disconnect(); gain.disconnect(); };
      source.start(start, offset);
      if (!started) { started = true; onStart(); }
      timer = window.setTimeout(() => void schedule((index + 1) % lengths.length, 0, end),
        Math.max(0, end - ctx.currentTime - lookAhead) * 1000);
    } catch {
      if (!controller.signal.aborted) timer = window.setTimeout(() => void schedule(index, offset, 0), 1500);
    }
  }

  void schedule(position.index, position.offset, 0);
  return {
    track,
    stop(fade: number): Position {
      controller.abort();
      clearTimeout(timer);
      const now = ctx.currentTime;
      let resume = position;
      for (const [source, part] of voices) {
        if (part.when <= now) {
          const elapsed = part.offset + now - part.when;
          resume = elapsed < lengths[part.index] / sampleRate
            ? { index: part.index, offset: elapsed } : { index: (part.index + 1) % lengths.length, offset: 0 };
        }
        source.stop(now + fade);
      }
      bus.gain.setValueAtTime(1, now);
      bus.gain.linearRampToValueAtTime(0, now + fade);
      window.setTimeout(() => bus.disconnect(), fade * 1000 + 100);
      return resume;
    },
  };
}

export function startMusic(scene: Phaser.Scene, title: boolean) {
  const ctx = (scene.sound as { context?: AudioContext }).context;
  if (!ctx) return;
  let track: Track = title ? 'title' : 'gameplay';
  let enabled = localStorage.getItem('kaiten-express:music') !== 'off';
  let position: Position = { index: 0, offset: 0 };
  let active: ReturnType<typeof stream> | undefined;
  let previous: typeof active;
  let disposed = false;
  let adActive = false;

  const play = () => {
    if (disposed || adActive || !enabled || document.hidden || ctx.state !== 'running' || active?.track === track) return;
    previous = active;
    const next = stream(ctx, track, position, () => {
      if (active !== next) return;
      previous?.stop(0.25);
      previous = undefined;
    });
    active = next;
  };
  const pause = () => {
    if (active) position = active.stop(0.035);
    active = undefined;
    previous?.stop(0.035);
    previous = undefined;
  };
  const unlock = () => {
    if (!enabled || disposed || adActive || document.hidden) return;
    if (ctx.state !== 'running') void ctx.resume().then(play).catch(() => {});
    else play();
  };
  const visibility = () => { if (document.hidden) pause(); else unlock(); };
  const contextChanged = () => { if (ctx.state === 'running') play(); else pause(); };
  const stop = () => {
    disposed = true;
    pause();
    document.removeEventListener('pointerup', unlock);
    document.removeEventListener('keydown', unlock);
    document.removeEventListener('visibilitychange', visibility);
    ctx.removeEventListener('statechange', contextChanged);
  };
  document.addEventListener('pointerup', unlock);
  document.addEventListener('keydown', unlock);
  document.addEventListener('visibilitychange', visibility);
  ctx.addEventListener('statechange', contextChanged);
  scene.events.once('shutdown', stop);
  scene.events.once('destroy', stop);
  play();
  return {
    enabled: () => enabled,
    setAdActive(value: boolean) {
      if (adActive === value || disposed) return;
      adActive = value;
      if (value) pause(); else unlock();
    },
    toggle() {
      enabled = !enabled;
      localStorage.setItem('kaiten-express:music', enabled ? 'on' : 'off');
      if (enabled) unlock(); else pause();
    },
    playGameplay() {
      if (track === 'gameplay') return;
      track = 'gameplay';
      position = { index: 0, offset: 0 };
      unlock();
    },
  };
}
