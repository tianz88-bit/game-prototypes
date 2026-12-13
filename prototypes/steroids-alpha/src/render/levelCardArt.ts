import { emblem, mark } from './slotArt';
import type Phaser from 'phaser';
import { partKey } from './shipArt';
import { text } from '../scenes/common';
import { SLOTS, WEAPON_CARD, isEvolveCard, isWeaponCard } from '../../sim/weapons';

const steel = 0x9caab5;
const gold = 0xeac47b;
/** Arrival: slide up this far (px) over SLIDE_MS, then glow strongly for CALM_MS before settling to a slow pulse. */
const SLIDE_PX = 36, SLIDE_MS = 260, CALM_MS = 800;
const evolutionArt = [
  partKey('chassis', 'human-nomad-battlecruiser-v3'),
  partKey('chassis', 'human-nomad-missile-cruiser-v1'),
];

export type CardFace = { x: number; y: number; w: number; h: number };

// Flight owns hit zones and authoritative picks. Colour follows slot, gold means evolution.
export class LevelCardArt {
  private readonly icons: Phaser.GameObjects.Image[];
  private readonly ready: Phaser.GameObjects.Text;
  private readonly tags: Phaser.GameObjects.Text[];
  private opening = -Infinity;
  private showing = false;
  private picked: { face: CardFace; at: number; evolution: boolean } | null = null;

  constructor(scene: Phaser.Scene) {
    this.icons = Array.from({ length: 3 }, () => scene.add.image(0, 0, '__WHITE').setVisible(false).setDepth(954));
    this.ready = text(scene, 0, 0, '', 10, '#2b1e08').setOrigin(.5).setDepth(955).setVisible(false);
    this.tags = Array.from({ length: 3 }, () => text(scene, 0, 0, 'SWAP +1', 8, '#10141a').setOrigin(.5).setDepth(955).setVisible(false));
  }

  /** Vertical offset (px) of the row while it slides in; 0 once it has arrived. */
  slide(now: number): number {
    const t = Math.max(0, Math.min(1, (now - this.opening) / SLIDE_MS));
    return SLIDE_PX * (1 - t) * (1 - t);
  }

  /** Width of a card's square icon well. */
  iconBox(face: CardFace): number {
    // Narrow phone cards keep room for the words.
    return face.w < 91 ? 0 : face.w < 122 ? 24 : 33;
  }

  begin(now: number, visible: boolean, newPick = false) {
    if (visible && (!this.showing || newPick)) this.opening = now;
    this.showing = visible;
    this.icons.forEach(icon => icon.setVisible(false));
    this.ready.setVisible(false);
    this.tags.forEach(t => t.setVisible(false));
  }

  confirm(face: CardFace, now: number, evolution: boolean) {
    this.picked = { face, at: now, evolution };
  }

  tray(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, waiting: number, now: number) {
    const age = now - this.opening;
    const pulse = age < CALM_MS ? .8 + .2 * Math.cos(age / 100) : .72 + .2 * Math.cos(age / 335);
    const glow = pulse + Math.max(0, 1-age/650);
    g.lineStyle(12,0x39caff,.09*glow).strokeRoundedRect(x,y,w,h,8);
    g.lineStyle(6,0x54dcff,.23*glow).strokeRoundedRect(x,y,w,h,8);
    g.fillStyle(0x070f1b,.94).fillRoundedRect(x,y,w,h,8);
    g.lineStyle(1.8,0x99f3ff,pulse).strokeRoundedRect(x,y,w,h,8);
    g.fillStyle(0x8df0ff,.9).fillRect(x+8,y+6,3,9);
    if (waiting > 1) {
      // Count pill on the tray itself, right end of the header line.
      this.ready.setVisible(true).setText(`${waiting} READY`);
      const pw = this.ready.width + 12, px = x + w - 6 - pw;
      g.fillStyle(0x9cefff, .95).fillRoundedRect(px, y + 3, pw, 14, 7);
      this.ready.setPosition(px + pw / 2, y + 10);
    }
  }

  finish(g: Phaser.GameObjects.Graphics, now: number) {
    if (!this.picked) return;
    const { x, y, w, h } = this.picked.face;
    const t = (now - this.picked.at) / 240;
    if (t >= 1) { this.picked = null; return; }
    const a = 1 - t;
    const light = this.picked.evolution ? gold : 0xe6eef3;
    g.lineStyle(1.5, light, a * .9).strokeRoundedRect(x + 2, y + 2, w - 4, h - 4, 4);
    g.lineStyle(2, light, a).lineBetween(x + 5, y + 3, x + 8 + (w - 16) * t, y + 3);
  }

  draw(g: Phaser.GameObjects.Graphics, slot: number, card: number, face: CardFace, tier: number, slots: number, now: number, variant: number) {
    const { x, y, w, h } = face;
    const evolve = isEvolveCard(card), weapon = isWeaponCard(card);
    // Slot colour (owner, 13 December 2026): Primary orange, Alt purple, Defense blue, Deploy green.
    const slotIndex = weapon ? card - WEAPON_CARD : SLOTS.findIndex(sl => sl.track === card), slotColour = SLOTS[slotIndex]?.colour;
    const colour = evolve ? gold : slotColour ?? steel, box = this.iconBox(face);
    g.fillStyle(0x040915).fillRoundedRect(x,y+3,w,h,6);
    g.fillStyle(evolve?0x30291e:0x1b2025).fillRoundedRect(x,y,w,h-2,4);
    g.lineStyle(1.6,colour,.94).strokeRoundedRect(x,y,w,h-2,4);
    g.lineStyle(1,0xffffff,.17).lineBetween(x+7,y+2,x+w-7,y+2);
    const cx=x+5+box/2,cy=y+h/2-1;
    if(box){
      g.fillStyle(0x07111e,.92).fillRoundedRect(x+4,cy-box/2,box+2,box,5);
      g.lineStyle(1,colour,.85).strokeRoundedRect(x+4,cy-box/2,box+2,box,5);
      g.fillStyle(colour,.15).fillTriangle(x+5,cy-box/2+3,x+box+4,cy-box/2+3,x+5,cy+box/2);
    }
    if(weapon || evolve || slotIndex>=0){
      const tag=this.tags[slot],tw=weapon?Math.min(w-9,75):48;
      g.fillStyle(colour).fillRoundedRect(x+5,y-6,tw,12,3);
      const name=SLOTS[slotIndex]?.label;
      const label=weapon?(w>83?name+' ':'')+(tier>slots?'SWAP':'SWAP +1'):evolve?'EVOLVE':name;
      tag.setText(label).setScale(1).setColor('#09111b').setFontStyle('bold').setVisible(true).setPosition(x+5+tw/2,y);
      tag.setScale(Math.min(1,(tw-4)/tag.width),1);
    }
    const key = evolve ? evolutionArt[card - 10] : undefined;
    const icon = this.icons[slot];
    if (box && key && icon.scene.textures.exists(key)) {
      icon.setTexture(key).setPosition(cx, cy).setVisible(true);
      const scale = Math.min((box - 6) / icon.frame.width, (h - 18) / icon.frame.height);
      icon.setDisplaySize(icon.frame.width * scale, icon.frame.height * scale);
    } else if(box) emblem(g,mark(slotIndex,variant),cx,cy,box*.48,colour);
    if(!evolve){
      const left=x+box+(box?10:5),size=(w-(left-x)-7)/slots;
      for(let i=0;i<slots;i++){
        g.fillStyle(i===tier-1?colour:i<tier?0x96a1aa:0x090d12).fillRoundedRect(left+i*size,y+h-9,size-2,4,1);
        if(i===tier-1)g.fillStyle(0xffffff,.78).fillRect(left+i*size,y+h-9,size-2,1.5);
      }
    }
    const age=now-this.opening-slot*32;
    if(age>=0&&age<400)g.lineStyle(2,0xeafaff,(1-age/400)*.85).strokeRoundedRect(x,y,w,h-2,6);
  }
}
