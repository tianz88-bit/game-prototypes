import type Phaser from 'phaser';
import { clientTune } from '../clientTune';
import {flightControls} from './hudLayout';

/** One canvas material language for the menu, cards, HUD and touch controls. */
export const UI = clientTune.render;
export const css = (colour:number):string => '#'+colour.toString(16).padStart(6,'0');

/** Left edge of the fire button's enlarged hit area, with a small visual gutter. */
export function controlClearRight(w:number,h=0):number {
  const t=clientTune.touch;
  const c=flightControls(w,h,t.dashButtonMargin,t.dashButtonRadius,t.fireButtonRadius);
  return Math.min(...Object.values(c).map(c=>c.x-c.hw))-14;
}

export function panel(g:Phaser.GameObjects.Graphics,x:number,y:number,w:number,h:number,
  accent=UI.uiBorder,active=false):void {
  const r=Math.max(0,Math.min(UI.uiRadius,h/3));
  g.fillStyle(0x060e20,.85);g.fillRoundedRect(x-1,y+3,w+2,h,r);
  g.fillStyle(active?0x203955:UI.uiPanel,.96);g.fillRoundedRect(x,y,w,h,r);
  g.lineStyle(2,0x081426,1);g.strokeRoundedRect(x,y,w,h,r);
  g.lineStyle(1,accent,active?1:.65);g.strokeRoundedRect(x+1,y+1,w-2,h-2,r);
  g.lineStyle(2,0xffedc7,active?.3:.13);g.lineBetween(x+r+3,y+3,x+w-r-3,y+3);
  g.fillStyle(accent,active?1:.65);g.fillRoundedRect(x+3,y+5,3,Math.max(2,h-10),1);
}

export function flightButton(g:Phaser.GameObjects.Graphics,x:number,y:number,w:number,h:number,active=false,locked=false):void {
  const edge=locked?0x53667a:active?0x76ecff:0x9fb8ce;
  g.fillStyle(0x040c18,.95).fillRoundedRect(x,y+3,w,h,8);
  g.fillStyle(locked?0x162032:active?0x154965:0x25364a,.98).fillRoundedRect(x,y,w,h,8);
  g.lineStyle(1.5,edge,.86).strokeRoundedRect(x+.5,y+.5,w-1,h-1,8);
  g.lineStyle(2,edge,locked?.14:.38).lineBetween(x+8,y+3,x+w-8,y+3);
  g.fillStyle(edge,active?1:.38).fillRoundedRect(x+w*.31,y+h-5,w*.38,2,1);
}

export const metal = {
  backdrop: 0x101419,
  well: 0x151a20,
  seam: 0x3c454e,
  steel: 0x9caab5,
  light: 0xe6edf2,
  muted: '#aab6c0',
  gold: 0xeac47b,
};

/** Recessed or raised menu surfaces built from the flight UI's graphite and steel palette. */
export function metalPanel(g:Phaser.GameObjects.Graphics,x:number,y:number,w:number,h:number,
  style:'recess'|'standard'|'selected'|'primary'|'evolution'='standard'):void {
  const primary=style==='primary', selected=style==='selected', evolution=style==='evolution', recess=style==='recess';
  const edge=primary?0x9eeaff:evolution?metal.gold:selected?0xd2dbe0:0x869099;
  const face=primary?0x234856:selected?0x3b4248:recess?0x15191e:0x272c32;
  const k=Math.min(h*.23,w*.12,h>100?14:8);
  const path=(d:number,dy=0)=>[
    {x:x+d+k,y:y+d+dy},{x:x+w-d,y:y+d+dy},{x:x+w-d,y:y+h-d-k+dy},
    {x:x+w-d-k,y:y+h-d+dy},{x:x+d,y:y+h-d+dy},{x:x+d,y:y+d+k+dy}];
  g.fillStyle(0x06090d,.94).fillPoints(path(0,3),true);
  g.fillStyle(recess?0x0c1014:0x41464a).fillPoints(path(0),true);
  g.fillStyle(face).fillPoints(path(2),true);
  if(!recess&&h<=80){
    // Three distinct planes keep the bevel visible on both Canvas and WebGL.
    g.fillStyle(0xd7e3ea,selected?.17:.095).fillPoints([
      {x:x+2,y:y+k+2},{x:x+k+2,y:y+2},{x:x+w-2,y:y+2},
      {x:x+w-2,y:y+h*.34},{x:x+2,y:y+h*.61}],true);
    g.fillStyle(0x070a10,.44).fillPoints([{x:x+2,y:y+h-6},{x:x+w-k+1,y:y+h-6},
      {x:x+w-2,y:y+h-k-4},{x:x+w-2,y:y+h-k},{x:x+w-k,y:y+h-2},{x:x+2,y:y+h-2}],true);
    g.lineStyle(1,0xf4f8fa,.31).lineBetween(x+2,y+k+2,x+k+2,y+2);
    if(selected)g.fillStyle(0xd6f6ff).fillRect(x+7,y+h*.34,3,h*.32);
  }
  g.lineStyle(1,edge,primary||selected||evolution?.9:recess?.33:.55).strokePoints(path(.5),true);
  g.lineStyle(1,0xffffff,recess?.08:.27).lineBetween(x+k+1,y+2,x+w-3,y+2);
  g.lineStyle(1,0x000000,.64).lineBetween(x+3,y+h-3,x+w-k-1,y+h-3);
  if(primary||selected||evolution)g.fillStyle(edge).fillRect(x+k+4,y+1,Math.min(58,w*.38),2);
  if(h>82&&w>140){
    for(const [px,py] of [[x+w-9,y+9],[x+9,y+h-9]]){
      g.fillStyle(0x07090c).fillCircle(px,py,3);
      g.fillStyle(0x6d7378).fillCircle(px,py-.5,2);
      g.lineStyle(1,0x24282b).lineBetween(px-1,py+1,px+1,py-1);
    }
  }
}

/** Etched steel turntable behind hangar previews. */
export function turntable(g:Phaser.GameObjects.Graphics,x:number,y:number,w:number,h:number){
  if(h<32)return;
  const r=Math.min(w,h)*.42;
  g.fillStyle(0x090d11,.95).fillRect(x,y,w,h);
  x+=w/2;y+=h/2;
  g.fillStyle(0x1d2329).fillCircle(x,y,r);
  g.lineStyle(1,0x8c969d,.28).strokeCircle(x,y,r-4);
  for(let i=0;i<24;i++){
    const a=i*Math.PI/12,dx=Math.cos(a),dy=Math.sin(a);
    g.lineStyle(i%6?1:3,0xbac4ca,i%6?.24:.66).lineBetween(x+dx*r,y+dy*r,x+dx*(r+(i%6?2:5)),y+dy*(r+(i%6?2:5)));
  }
}

export function flightControlFace(g:Phaser.GameObjects.Graphics,x:number,y:number,r:number,active:boolean):void {
  g.fillStyle(0x14191e,.9).fillCircle(x,y+2,r+1);
  g.fillStyle(active?0x303942:0x20262c,.95).fillCircle(x,y,r);
  g.lineStyle(1.5,active?0xc5d2dc:0x88949f,active?.9:.55).strokeCircle(x,y,r-1);
  g.lineStyle(1,0xc5d2dc,active?.5:.22);g.beginPath();g.arc(x,y,r-4,Math.PI*1.18,Math.PI*1.82);g.strokePath();
}

export function controlFace(g:Phaser.GameObjects.Graphics,x:number,y:number,r:number,accent:number,active:boolean):void {
  g.fillStyle(0x071425,.9);g.fillCircle(x,y+3,r+1);
  g.fillStyle(active?0x254463:UI.uiPanel,active?.96:.87);g.fillCircle(x,y,r);
  g.lineStyle(3,0x071425,1);g.strokeCircle(x,y,r);
  g.lineStyle(2,accent,active?1:.65);g.strokeCircle(x,y,r-2);
  g.lineStyle(2,0xffedc7,.24);g.beginPath();g.arc(x,y,r-6,Math.PI*1.15,Math.PI*1.85);g.strokePath();
}
