import type Phaser from 'phaser';

const tracks = {
  title: new URL('../audio/title.mp3', import.meta.url).href,
  gameplay: new URL('../audio/gameplay.mp3', import.meta.url).href,
};
type Track = keyof typeof tracks;

/** Loop decoded PCM on the audio clock so the browser never seeks at the seam. */
export function startMusic(scene: Phaser.Scene, title: boolean) {
  const ctx = (scene.sound as { context?: AudioContext }).context;
  if (!ctx) return;
  let track: Track = title ? 'title' : 'gameplay';
  let enabled = localStorage.getItem('kaiten-express:music') !== 'off';
  let disposed = false;
  let generation = 0;
  let offset = 0;
  let voice: { source: AudioBufferSourceNode; gain: GainNode; start: number; track: Track } | undefined;
  const buffers = new Map<Track, Promise<AudioBuffer>>();

  function fadeOut() {
    if (!voice) return;
    const {source, gain, start} = voice;
    offset = (ctx!.currentTime - start) % source.buffer!.duration;
    const now = ctx!.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, 0.06);
    source.stop(now + 0.35);
    voice = undefined;
  }

  async function play() {
    if (disposed || !enabled || document.hidden || voice?.track === track) return;
    const current = ++generation;
    const key = track;
    let buffer = buffers.get(key);
    if (!buffer) {
      buffer = fetch(tracks[key]).then(r => {
        if (!r.ok) throw Error(String(r.status));
        return r.arrayBuffer();
      }).then(data => ctx!.decodeAudioData(data));
      buffers.set(key, buffer);
    }
    try {
      const decoded = await buffer;
      if (current !== generation || disposed || ctx!.state !== 'running') return;
      const switching = voice && voice.track !== key;
      fadeOut();
      if (switching) offset = 0;
      const source = ctx!.createBufferSource(), gain = ctx!.createGain(), now = ctx!.currentTime;
      source.buffer = decoded;
      source.loop = true;
      source.connect(gain).connect(ctx!.destination);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(key === 'title' ? 0.24 : 0.18, now + 0.35);
      source.onended = () => { source.disconnect(); gain.disconnect(); };
      source.start(now, offset);
      voice = {source, gain, track: key, start: now - offset};
    } catch { if (buffers.get(key) === buffer) buffers.delete(key); }
  }

  const unlock = () => {
    if (!enabled) return;
    if (ctx.state !== 'running') void ctx.resume().then(play).catch(() => {});
    else void play();
  };
  const visibility = () => {
    if (document.hidden) { ++generation; fadeOut(); }
    else void play();
  };
  const stop = () => {
    if (disposed) return;
    disposed = true;
    fadeOut();
    buffers.clear();
    document.removeEventListener('pointerup', unlock);
    document.removeEventListener('keydown', unlock);
    document.removeEventListener('visibilitychange', visibility);
    ctx.removeEventListener('statechange', play);
  };
  document.addEventListener('pointerup', unlock);
  document.addEventListener('keydown', unlock);
  document.addEventListener('visibilitychange', visibility);
  ctx.addEventListener('statechange', play);
  scene.events.once('shutdown', stop);
  scene.events.once('destroy', stop);
  void play();
  return {
    enabled: () => enabled,
    toggle() {
      enabled = !enabled;
      localStorage.setItem('kaiten-express:music', enabled ? 'on' : 'off');
      if (enabled) unlock(); else { ++generation; fadeOut(); }
    },
    playGameplay() {
      if (track === 'gameplay') return;
      track = 'gameplay';
      offset = 0;
      unlock();
    },
  };
}
