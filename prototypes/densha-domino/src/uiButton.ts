import { GAME_FONT } from './gameFont';
import Phaser from 'phaser';
import {Button} from 'dig-kit';
import {PIXEL_RATIO} from './pixelRatio';
import {tune} from './tune';
/** Local text treatment; shared dig-kit stays pinned and unchanged. */
const SINK=3;
export class GameButton extends Button {
  constructor(...args:ConstructorParameters<typeof Button>){super(...args);
    const scene=args[0],onTap=args[8],c=this.container;
    c.setScale(tune.feel.buttonIntroScale);scene.tweens.add({targets:c,scale:1,duration:tune.feel.motionBase,ease:tune.feel.uiEase});
    // Press-down (owner, 30 November 2026, after Food Fitter): the face sinks onto its shadow while held and pops
    // back on release, like a physical key, instead of a rubbery squash. dig-kit already draws the sunk face for
    // `pressed`; the label and icons move with it here.
    const self=this as unknown as {pressed:boolean;redraw():void;gfx:Phaser.GameObjects.Graphics};
    const sink=(down:boolean)=>{
      if(self.pressed===down)return;self.pressed=down;self.redraw();
      for(const child of c.list)if(child!==self.gfx)(child as unknown as {y:number}).y+=down?SINK:-SINK;
    };
    c.removeAllListeners('pointerdown');c.removeAllListeners('pointerup');c.removeAllListeners('pointerout');
    c.on('pointerdown',()=>{scene.tweens.killTweensOf(c);c.setScale(1);sink(true);onTap();});
    const release=()=>{if(!self.pressed)return;sink(false);scene.tweens.add({targets:c,scale:{from:1.04,to:1},duration:tune.feel.motionFast,ease:tune.feel.uiEase});};
    c.on('pointerup',release);c.on('pointerout',release);c.on('pointerupoutside',release);
    c.once('destroy',()=>scene.tweens.killTweensOf(c));
    for(const child of this.container.list)if(child instanceof Phaser.GameObjects.Text)child.setStyle({fontFamily:GAME_FONT, fontStyle:'bold',strokeThickness:0,color:'#fffaf0',resolution:PIXEL_RATIO});
  }
}
