import { emblem, mark } from './slotArt';
import type Phaser from 'phaser';
import { partKey } from './shipArt';
import { text } from '../scenes/common';
import { clientTune } from '../clientTune';
import { SLOTS, WEAPON_CARD, isEvolveCard, isWeaponCard } from '../../sim/weapons';

const steel = 0x9caab5;
const gold = 0xeac47b;
const evolutionArt = [
  partKey('chassis', 'human-nomad-battlecruiser-v3'),
  partKey('chassis', 'human-nomad-missile-cruiser-v1'),
  partKey('armour','carrier'),
];

export type CardFace = { x: number; y: number; w: number; h: number };

// Flight owns hit zones and authoritative picks. Colour follows slot, gold means evolution.
export class LevelCardArt {
  private readonly icons: Phaser.GameObjects.Image[];
  private readonly ready: Phaser.GameObjects.Text;
  private readonly tags: Phaser.GameObjects.Text[];
  private opening = -Infinity;
  private closing = -Infinity;
  private showing = false;
  /** 0..1, the slow pulse shared by the tray and its cards (set in tray()). */
  private breath = 0;
  private picked: { face: CardFace; at: number; evolution: boolean } | null = null;

  constructor(scene: Phaser.Scene) {
    this.icons = Array.from({ length: 3 }, () => scene.add.image(0, 0, '__WHITE').setVisible(false).setDepth(954));
    this.ready = text(scene, 0, 0, '', 10, '#2b1e08').setOrigin(.5).setDepth(955).setVisible(false);
    this.tags = Array.from({ length: 3 }, () => text(scene, 0, 0, 'SWAP +1', 8, '#10141a').setOrigin(.5).setDepth(955).setVisible(false));
  }

  /**
   * Slide in and out (owner, 19 December 2026: "Both upgrade panels slide in and out when appearing to
   * attract attention"): how far the row is off its place, 0 (in place) to 1 (off screen). It arrives
   * with a small overshoot over levelNudge.slideInMs and leaves over slideOutMs. null once it has left.
   */
  away(now: number): number | null {
    const t = clientTune.levelNudge;
    if (this.showing) {
      const k = Math.max(0, Math.min(1, (now - this.opening) / Math.max(1, t.slideInMs))), c = 1.6;
      // Ease out with overshoot (back): passes its place a little, then settles.
      return 1 - (1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2));
    }
    const k = (now - this.closing) / Math.max(1, t.slideOutMs);
    return k >= 1 ? null : Math.max(0, k * k * k);
  }

  /** Each card's bob (px), a wave running across the three (owner, 19 December 2026: "a wavey animation"). */
  wave(slot: number, now: number): number {
    const t = clientTune.levelNudge;
    return t.wavePx * Math.sin(now * 2 * Math.PI / (Math.max(.2, t.waveSeconds) * 1000) - slot * t.wavePhase);
  }

  /** Width of a card's square icon well. */
  iconBox(face: CardFace): number {
    // Narrow phone cards keep room for the words.
    return face.w < 91 ? 0 : face.w < 122 ? 24 : 33;
  }

  begin(now: number, visible: boolean, newPick = false) {
    if (visible && (!this.showing || newPick)) this.opening = now;
    if (!visible && this.showing) this.closing = now;
    this.showing = visible;
    this.icons.forEach(icon => icon.setVisible(false));
    this.ready.setVisible(false);
    this.tags.forEach(t => t.setVisible(false));
  }

  confirm(face: CardFace, now: number, evolution: boolean) {
    this.picked = { face, at: now, evolution };
  }

  tray(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, waiting: number, now: number) {
    // One slow breath for the whole menu (owner, 19 December 2026): the halo swells and the cards
    // brighten together, once per levelNudge.trayPulseSeconds, after a short bright flash as the row arrives.
    const age = now - this.opening;
    this.breath = .5 - .5 * Math.cos(age * 2 * Math.PI / (Math.max(.2, clientTune.levelNudge.trayPulseSeconds) * 1000));
    const glow = .55 + .9 * this.breath + Math.max(0, 1-age/650);
    g.lineStyle(18,0x39caff,.06*glow).strokeRoundedRect(x-3,y-3,w+6,h+6,10);
    g.lineStyle(10,0x39caff,.1*glow).strokeRoundedRect(x,y,w,h,8);
    g.lineStyle(5,0x54dcff,.22*glow).strokeRoundedRect(x,y,w,h,8);
    g.fillStyle(0x070f1b,.94).fillRoundedRect(x,y,w,h,8);
    g.lineStyle(1.8,0x99f3ff,.6+.4*this.breath).strokeRoundedRect(x,y,w,h,8);
    if (waiting > 1) {
      // Count pill straddling the tray's top edge, right end.
      this.ready.setVisible(true).setText(`${waiting} READY`);
      const pw = this.ready.width + 12, px = x + w - 6 - pw;
      g.fillStyle(0x9cefff, .95).fillRoundedRect(px, y - 7, pw, 14, 7);
      this.ready.setPosition(px + pw / 2, y);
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
    const slotIndex = weapon ? (card - WEAPON_CARD)%4 : SLOTS.findIndex(sl => sl.track === card), slotColour = SLOTS[slotIndex]?.colour;
    const colour = evolve ? gold : slotColour ?? steel, box = this.iconBox(face);
    g.fillStyle(0x040915).fillRoundedRect(x,y+3,w,h,6);
    g.fillStyle(evolve?0x30291e:0x1b2025).fillRoundedRect(x,y,w,h-2,4);
    g.lineStyle(1.6,colour,.94).strokeRoundedRect(x,y,w,h-2,4);
    g.fillStyle(colour,.05+.07*this.breath).fillRoundedRect(x,y,w,h-2,4);
    g.lineStyle(4,colour,.08+.16*this.breath).strokeRoundedRect(x-1,y-1,w+2,h,5);
    g.lineStyle(1,0xffffff,.17).lineBetween(x+7,y+2,x+w-7,y+2);
    const cx=x+5+box/2,cy=y+h/2-1;
    if(box){
      g.fillStyle(0x07111e,.92).fillRoundedRect(x+4,cy-box/2,box+2,box,5);
      g.lineStyle(1,colour,.85).strokeRoundedRect(x+4,cy-box/2,box+2,box,5);
      g.fillStyle(colour,.15).fillTriangle(x+5,cy-box/2+3,x+box+4,cy-box/2+3,x+5,cy+box/2);
    }
    if(weapon || evolve){
      // Only the tags that change what a pick means (a weapon swap, an evolution); colour already names the slot.
      const tag=this.tags[slot],tw=weapon?(tier>slots?36:48):48;
      g.fillStyle(colour).fillRoundedRect(x+5,y-6,tw,12,3);
      const label=weapon?(tier>slots?'SWAP':'SWAP +1'):'EVOLVE';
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
