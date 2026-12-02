import type Phaser from 'phaser';
import { Sfx, type SfxOptions } from 'dig-kit';

/**
 * Sound effects from the art zip (loose/sfx-<name>.ogg or .mp3, Kenney CC0 packs), with the synthesised
 * dig-kit sounds as the fallback for any sample that is missing or still decoding. dig-kit stays unchanged.
 */
export class GameSfx extends Sfx {
  private readonly audio: AudioContext | null;
  private adActive = false;
  private voices = new Set<AudioBufferSourceNode>();
  private gain: GainNode | null = null;
  private readonly buffers = new Map<string, AudioBuffer[]>();

  constructor(scene: Phaser.Scene, private readonly options: SfxOptions) {
    super(scene, options);
    this.audio = (scene.sound as unknown as { context?: AudioContext }).context ?? null;
    const manifest = scene.cache.json.get('dd_manifest') as { path: string; hash?: string }[] | undefined;
    if (!this.audio) return;
    const probe = new Audio();
    const ext = probe.canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'mp3';
    // sfx-<name>.ogg, or numbered variants sfx-<name>-1.ogg, sfx-<name>-2.ogg picked at random.
    const pattern = new RegExp(`^loose/sfx-([a-z]+)(?:-\\d+)?\\.${ext}$`);
    const samples: [string, string][] = [
      ['orderup', new URL('../audio/orderup.mp3', import.meta.url).href],
      ['chainpickup', new URL('../audio/chainpickup.mp3', import.meta.url).href],
      ['perfectservice', new URL('../audio/perfectservice.mp3', import.meta.url).href],
      ['onemorego', new URL('../audio/onemorego.mp3', import.meta.url).href],
    ];
    const bundled = new Set(samples.map(([name]) => name));
    for (const entry of manifest ?? []) {
      const name = pattern.exec(entry.path)?.[1];
      if (!name || bundled.has(name)) continue;
      const url = 'assets/' + entry.path + (entry.hash ? '?v=' + encodeURIComponent(entry.hash) : '');
      samples.push([name, url]);
    }
    for (const [name, url] of samples) {
      void fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((data) => this.audio!.decodeAudioData(data))
        .then((buffer) => { const list = this.buffers.get(name) ?? []; list.push(buffer); this.buffers.set(name, list); })
        .catch(() => { /* missing sample: synth fallback stays */ });
    }
  }

  /** Plays a sample at a playback rate (1 = as recorded). False when it is not loaded, so callers fall back. */
  sample(name: string, rate = 1, volume = 1, delay = 0): boolean {
    if (this.adActive || document.hidden || !this.options.volume()) return true;
    const list = this.buffers.get(name);
    if (!list?.length || !this.audio) return false;
    if (this.audio.state === 'suspended') void this.audio.resume();
    if (!this.gain) { this.gain = this.audio.createGain(); this.gain.connect(this.audio.destination); }
    this.gain.gain.setTargetAtTime(this.options.volume(), this.audio.currentTime, 0.008);
    const src = this.audio.createBufferSource();
    src.buffer = list[Math.floor(Math.random() * list.length)];
    src.playbackRate.value = rate;
    const g = this.audio.createGain();
    g.gain.value = volume;
    src.connect(g).connect(this.gain);
    this.voices.add(src);
    src.onended = () => { this.voices.delete(src); src.disconnect(); g.disconnect(); };
    src.start(this.audio.currentTime + delay);
    return true;
  }

  setAdActive(active: boolean): void {
    this.adActive = active;
    if (!active || !this.audio || !this.gain) return;
    const now = this.audio.currentTime;
    this.gain.gain.setValueAtTime(this.gain.gain.value, now);
    this.gain.gain.linearRampToValueAtTime(0, now + 0.025);
    for (const voice of this.voices) voice.stop(now + 0.025);
  }

  has(name: string): boolean { return !!this.buffers.get(name)?.length; }

  override uiTap(): void { if (!this.sample('tap', 1, 0.8)) super.uiTap(); }
  override miss(): void { if (!this.sample('bonk')) super.miss(); }
  override cleared(): void { if (!this.sample('win')) super.cleared(); }
  override treasure(): void { if (!this.sample('reward')) super.treasure(); }
}
