import Phaser from 'phaser';
import { PIXEL_RATIO } from 'dig-kit';
import { mountDebugPanel } from './debug/debugPanel';
import { HEIGHT, WIDTH } from './env';
import { intents } from './input/intents';
import { store } from './net/store';
import { AccountScene } from './scenes/account';
import { BaseScene } from './scenes/base';
import { BootScene } from './scenes/boot';
import { DigScene } from './scenes/dig';
import { HudScene } from './scenes/hud';
import { MailScene } from './scenes/mail';
import { RaidScene } from './scenes/raid';
import { ShopScene } from './scenes/shop';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'app',
  backgroundColor: '#15121c',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: WIDTH * PIXEL_RATIO,
    height: HEIGHT * PIXEL_RATIO,
  },
  // Phaser's own input is off: src/input/intents.ts is the only reader of pointer and keys.
  input: { mouse: false, touch: false, keyboard: false, gamepad: false },
  scene: [BootScene, HudScene, DigScene, BaseScene, MailScene, ShopScene, RaidScene, AccountScene],
});

game.events.once(Phaser.Core.Events.READY, () => intents.attach(game.canvas));
mountDebugPanel();

// Handle for Playwright checks (read-only inspection of the store).
(window as unknown as { prospectors: unknown }).prospectors = { game, store, intents };
