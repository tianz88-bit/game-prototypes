import type Phaser from 'phaser';
import { Sfx, type SfxOptions } from 'dig-kit';
import { gameAudioAllowed, isPlaygamaBuild } from './platform';

const names = ['tap', 'bonk', 'clack', 'exit', 'reward', 'star', 'stop', 'whoosh', 'win'] as const;
const key = (name: string) => 'dd_sfx_' + name;

export function preloadSamples(scene: Phaser.Scene, files: Map<string, { hash?: string }>): void {
  for (const name of names) {
    const urls = ['ogg', 'mp3'].flatMap(format => {
      const path = 'loose/sfx-' + name + '.' + format;
      const file = files.get(path);
      return file ? ['assets/' + path + (file.hash ? '?v=' + encodeURIComponent(file.hash) : '')] : [];
    });
    if (urls.length) scene.load.audio(key(name), urls);
  }
}

/** Playgama uses the packaged samples. The standalone build keeps its original fallback. */
export class GameSfx {
  private readonly fallback?: Sfx;

  constructor(private readonly scene: Phaser.Scene, private readonly options: SfxOptions) {
    if (!isPlaygamaBuild) this.fallback = new Sfx(scene, options);
  }

  sample(name: string, rate = 1, volume = 1, delay = 0): boolean {
    if (!this.scene.cache.audio.exists(key(name))) return false;
    if (gameAudioAllowed() && this.options.volume() > 0) {
      this.scene.sound.play(key(name), { rate, volume: volume * this.options.volume(), delay });
    }
    return true;
  }

  tone(...args: Parameters<Sfx['tone']>): void { if (gameAudioAllowed()) this.fallback?.tone(...args); }
  noise(...args: Parameters<Sfx['noise']>): void { if (gameAudioAllowed()) this.fallback?.noise(...args); }
  uiTap(): void { if (!this.sample('tap', 1, 0.8) && gameAudioAllowed()) this.fallback?.uiTap(); }
  miss(): void { if (!this.sample('bonk') && gameAudioAllowed()) this.fallback?.miss(); }
  cleared(): void { if (!this.sample('win') && gameAudioAllowed()) this.fallback?.cleared(); }
  treasure(): void { if (!this.sample('reward') && gameAudioAllowed()) this.fallback?.treasure(); }
}
