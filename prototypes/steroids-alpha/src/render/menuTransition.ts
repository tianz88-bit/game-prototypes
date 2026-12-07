import type Phaser from 'phaser';

const leaving=new WeakSet<Phaser.Scene>();
const duration=145;
const reducedMotion=():boolean=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function revealMenuScreen(scene:Phaser.Scene):void{
  if(!reducedMotion())scene.cameras.main.fadeIn(duration,9,16,23);
}

export function menuScreenLeaving(scene:Phaser.Scene):boolean{
  return leaving.has(scene);
}

/** Fade the current screen while preserving its input and scene ownership. */
export function leaveMenuScreen(scene:Phaser.Scene,open:()=>void):void{
  if(leaving.has(scene))return;
  if(reducedMotion()){open();return;}
  leaving.add(scene);
  const reset=()=>leaving.delete(scene);
  scene.events.once('shutdown',reset);
  scene.cameras.main.fadeOut(duration,9,16,23);
  scene.time.delayedCall(duration,()=>{
    scene.events.off('shutdown',reset);
    reset();
    open();
  });
}
