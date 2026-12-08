// Boot / login: guest account on first launch (no signup wall), public config, the login tick
// (idle summary arrives with it), then the dig view. Offline at launch shows the last saved state.
import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../env';
import { store } from '../net/store';
import { setupCamera } from '../ui/ui';
import { hud } from './hud';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  create(): void {
    setupCamera(this, WIDTH, HEIGHT);
    this.scene.launch('hud');
    this.scene.launch('dig');
    this.scene.bringToTop('hud');
    void this.start();
  }

  private async start(): Promise<void> {
    try {
      await store.boot();
    } catch {
      store.toast(store.state ? 'Offline: showing your last saved state' : 'Could not reach the server. Retrying…', 'error');
      this.time.delayedCall(8000, () => void this.start());
      return;
    }
    hud(this).drawBar();
  }
}

