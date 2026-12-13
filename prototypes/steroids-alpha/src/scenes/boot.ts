// Loads the ship art, then goes to the menu (or straight to a planet with ?planet=).
import Phaser from 'phaser';
import { loadType } from '../render/fonts';
const typeReady=loadType();
import { URL_PLANET, logicalSize } from '../base';
import { isPlanetId } from '../../sim/planets';
import { prepareShipArt, queueShipArt } from '../render/shipArt';
import { preparePaintedRocks, queuePaintedRocks } from '../render/rockPainted';
import { prepareTerrain, queueTerrain } from '../render/planetGround';
import { fitCamera, text, versionStamp } from './common';
import { queueCombatArt, prepareCombatArt } from '../render/combatSprites';
import { queueBuildingArt, prepareBuildingArt } from '../render/buildingRig';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  preload(): void {
    fitCamera(this);
    const { w, h } = logicalSize();
    const label = text(this, w / 2, h / 2, 'Loading ships…', 16, '#8fa2c8').setOrigin(0.5);
    versionStamp(this);
    this.load.on(Phaser.Loader.Events.PROGRESS, (p: number) => {
      const progress = Math.round(p * 100);
      label.setText(`Loading ships… ${progress}%`);
      window.dispatchEvent(new CustomEvent('steroids:loading', { detail: progress }));
    });
    // A missing part is not fatal: prepareShipArt() falls back to placeholder shapes.
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, (file: Phaser.Loader.File) => console.warn('Ship art failed to load:', file.key));
    queueShipArt(this);
    queuePaintedRocks(this);
    queueTerrain(this);
    queueCombatArt(this);
    queueBuildingArt(this);
  }

  create(): void {
    prepareShipArt(this);
    preparePaintedRocks(this);
    prepareTerrain(this);
    prepareCombatArt(this);
    prepareBuildingArt(this);
    // Never block the loading screen on font support.
    void Promise.race([typeReady,new Promise(resolve=>setTimeout(resolve,350))]).then(()=>{
      if(this.scene.isActive())this.enter();
    });
  }

  private enter(): void {
    if (new URLSearchParams(location.search).get('rigReview') === '1') this.scene.start('rig-review');
    else if (isPlanetId(URL_PLANET)) this.scene.start('flight', { planet: URL_PLANET });
    else this.scene.start('menu');
  }
}
