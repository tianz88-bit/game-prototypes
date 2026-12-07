import { leaveMenuScreen, menuScreenLeaving, revealMenuScreen } from '../render/menuTransition';
import { drawUnlockEmblem } from '../render/flightIndicators';
import { shipPreview } from '../render/shipPreview';
import {shipStatBars,shipCardLayout} from '../render/hangarStats';
// Hangar: buy permanent ship/evolution/cosmetic unlocks with banked credits and equip the next mission. Buying takes two taps (tap, then tap again to confirm); the
// server sets the price and checks the balance. Equipping is saved locally and sent on drop-in,
// where the server shows only what the account owns. Placeholder look: Phaser canvas only.
import Phaser from 'phaser';
import { logicalSize } from '../base';
import { intents } from '../input/intents';
import { fitCamera, text, versionStamp } from './common';
import { loadSave, writeSave } from '../save';
import { css, metal, metalPanel } from '../render/ui';
import { TUNE } from '../../sim/tune';
import { UNLOCKS, selectedFighter, evolutionBuild, effectiveOwned, unclaimedLegacy, unlockPrice } from '../../sim/unlocks';
import type { Unlock } from '../../sim/unlocks';
import { buyUnlock, ensureAccount } from '../net/account';

/** Categories, one per tab (owner request: the shop by category). */
const TABS: { label: string; items: string[] }[] = [
  { label: 'SHIPS', items: ['ship.sparrow', 'ship.scrappy', 'ship.interceptor'] },
  { label: 'PALETTES', items: ['palette.0', 'palette.1', 'palette.2', 'palette.3'] },
  { label: 'FLAMES', items: ['flame.green', 'flame.violet', 'flame.white', 'flame.red'] },
  { label: 'SHIELDS', items: ['shield.green', 'shield.gold', 'shield.pink'] },
  { label: 'KILL FX', items: ['killfx.nova'] },
  { label: 'BADGES', items: ['badge.crown', 'badge.spark', 'badge.skull'] },
  { label: 'NAMES', items: ['tag.gold', 'tag.mint', 'tag.rose'] },
  { label: 'EXTRAS', items: ['runlog'] },
  {label:'EVOLVE',items:[]},
];
/** The open tab, kept while the game is open (back to the menu and in again). */
let openTab = 0;

interface Card {
  u: Unlock;
  x: number;
  y: number;
  w: number;
  h: number;
}

export class HangarScene extends Phaser.Scene {
  credits: number | null = null;
  unlocks: string[] = [];
  cards: Card[] = [];
  private builds:{u:Unlock;x:number;y:number;w:number;h:number}[]=[];
  private evolutionShortcut:{x:number;y:number;w:number;h:number}|null=null;
  backButton = { x: 0, y: 0, w: 0, h: 0 };
  reviewButton = { x: 0, y: 0, w: 108, h: 32 };
  tabs: { index: number; label: string; x: number; y: number; w: number; h: number }[] = [];
  /** The item waiting for its confirming second tap. */
  private armed: string | null = null;
  private note = '';
  private busy = false;
  private showRuns = false;

  constructor() {
    super('hangar');
  }

  create(data: { credits?: number | null; unlocks?: string[]; tab?: 'evolution' }): void {
    revealMenuScreen(this);
    this.credits = data?.credits ?? null;
    this.unlocks = data?.unlocks ?? [];
    if (data?.tab === 'evolution') openTab = TABS.findIndex(t => t.label === 'EVOLVE');
    this.armed = null;
    this.note = '';
    this.showRuns = false;
    this.layout();
    this.game.events.on('dpr', this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off('dpr', this.layout, this));
    intents.drainTaps();
    void ensureAccount().then((a) => {
      if (!a || !this.scene.isActive()) return;
      this.credits = a.balance;
      this.unlocks = a.unlocks;
      this.layout();
    });
  }

  /** Owned: bought, free (Scrappy, the default palette) or converted from a hull tint. */
  private owned(id: string): boolean {
    return effectiveOwned(this.unlocks).has(id);
  }

  /** What an item costs this account now: 0 while a gold or ice tint can be exchanged for a palette. */
  private priceOf(u: Unlock): number | null {
    if (u.slot === 'palette' && unclaimedLegacy(this.unlocks)) return 0;
    return unlockPrice(u, TUNE);
  }

  private layout(): void {
    for (const child of this.children.list.slice()) child.destroy();
    fitCamera(this);
    const { w, h } = logicalSize();
    this.add.rectangle(w / 2, h / 2, w, h, metal.backdrop);
    const rail=this.add.graphics();
    rail.lineStyle(1,metal.seam,.85).lineBetween(20,48,w-20,48);
    text(this, w / 2, 26, w<900?`HANGAR · ${this.credits??'…'} CR`:'HANGAR', w<900?14:24, css(metal.light)).setOrigin(0.5);
    if(w>=900)text(this, 136, 26, `CREDITS ${this.credits ?? '…'}`, 14, metal.muted).setOrigin(0, 0.5);
    this.backButton = { x: 20 + 50, y: 26, w: 100, h: 32 };
    metalPanel(rail, 20, 10, 100, 32);
    text(this, 70, 26, 'BACK', 13).setOrigin(0.5);
    this.reviewButton = { x: w - 70, y: 26, w: 108, h: 32 };
    metalPanel(rail, w - 124, 10, 108, 32,'recess');
    text(this, w - 70, 26, 'RIG REVIEW', 12).setOrigin(.5);

    const savedLook = loadSave().look ?? {};
    const look = { ...savedLook, ship: selectedFighter(savedLook, this.unlocks).id };
    const gap = 8;
    // Tabs: one per category.
    const tw = Math.min(124, (w - 40 - gap * (TABS.length - 1)) / TABS.length);
    const tLeft = (w - (tw * TABS.length + gap * (TABS.length - 1))) / 2;
    this.tabs = TABS.map((t, i) => {
      const x = tLeft + i * (tw + gap) + tw / 2;
      const y = 70;
      const on = i === openTab;
      metalPanel(rail, x - tw / 2, y - 16, tw, 32, on ? 'selected' : 'recess');
      text(this, x, y, t.label, tw < 56 ? 8 : tw < 100 ? 11 : 12, on ? '#ffffff' : metal.muted).setOrigin(0.5);
      return { index: i, label: t.label, x, y, w: tw, h: 32 };
    });
    // The open category's items, large cards.
    this.builds=[];this.cards=[];this.evolutionShortcut=null;
    if(TABS[openTab].label==='EVOLVE'){this.drawEvolution(w,h);versionStamp(this);return;}
    const items = TABS[openTab].items;
    const shipTab = openTab === 0;
    const visualTab = shipTab || openTab === 1;
    const cols = shipTab ? 4 : Math.min(4, Math.max(1, items.length));
    const cw = Math.min(250, (w - 40 - gap * (cols - 1)) / cols);
    const ch = shipTab ? shipCardLayout(w,h).ch : visualTab ? Math.min(270, h - 158) : Math.min(84, (h - 104 - 50) / 2 - gap);
    const top = 104;
    const left = (w - (cw * cols + gap * (cols - 1))) / 2;
    this.cards = [];
    items.forEach((id, n) => {
      {
        const c = n % cols;
        const r = Math.floor(n / cols);
        const u = UNLOCKS.find((x) => x.id === id);
        if (!u) return;
        const x = left + c * (cw + gap) + cw / 2;
        const y = top + r * (ch + gap) + ch / 2;
        const owned = this.owned(u.id);
        // Defaults count as equipped when nothing else is chosen in their slot.
        const equipped = u.slot !== 'qol' && (look[u.slot] === u.id || (!look[u.slot] && !!u.free));
        const armed = this.armed === u.id;
        const g = this.add.graphics();
        metalPanel(g, x - cw / 2, y - ch / 2, cw, ch, armed?'primary':equipped?'selected':owned?'standard':'recess');
        if(shipTab){
          const price=this.priceOf(u),status=equipped?'FLYING':armed?'Tap to confirm':owned?'Tap to fly':`${price} credits`;
          this.drawShipStats(u.index??0,u.name,status,x,y,cw,ch,Number((look.palette??'palette.0').split('.')[1]),equipped?metal.light:metal.steel);
          this.cards.push({u,x,y,w:cw,h:ch});return;
        }
        // Swatch on the left: colour, flame colours or the badge glyph.
        if (visualTab) {
          const chassis = shipTab ? (u.index ?? 0) : (selectedFighter(look,this.unlocks).index!);
          const palette = shipTab ? Number((look.palette ?? 'palette.0').split('.')[1]) : (u.index ?? 0);
          shipPreview(this, chassis, palette, x, y-ch/2+(ch-60)/2+6, cw-36, ch-76, { spin: true, relative: shipTab });
          if (u.palette) u.palette.forEach((p,i)=>{g.fillStyle(p,1);g.fillRoundedRect(x-26+i*18,y+ch/2-63,14,5,1);});
        }
        else drawUnlockEmblem(g,u,x-cw/2+(cw<175?25:32),y,Math.min(cw<175?36:48,ch-18));
        const price = this.priceOf(u);
        const status = equipped ? (u.slot === 'ship' ? 'FLYING' : 'EQUIPPED') : armed ? 'Tap to confirm' : owned ? (u.slot === 'qol' ? 'OWNED · tap to view' : u.slot === 'ship' ? 'OWNED · tap to fly' : 'OWNED · tap to wear') : price === 0 ? 'FREE (old tint)' : `${price} credits`;
        const small = cw < (visualTab ? 160 : 210);
        text(this, visualTab ? x-cw/2+14 : x-cw/2+(cw<175?50:64), visualTab ? y+ch/2-38 : y-10, u.name, small ? 11 : 15, '#e8f0ff').setOrigin(0, 0.5);
        text(this, visualTab ? x-cw/2+14 : x-cw/2+(cw<175?50:64), visualTab ? y+ch/2-17 : y+11, status, cw<175 ? 9 : small ? 10 : 12, equipped || armed ? '#eff5f8' : metal.muted).setOrigin(0, 0.5);
        this.cards.push({ u, x, y, w: cw, h: ch });
      }
    });
    if (openTab === 0) {
      // The Battlecruiser is not bought here: fighters evolve into it during a run (owner design).
      const x = left + 3*(cw+gap)+cw/2, y = top+ch/2;
      const g=this.add.graphics();
      metalPanel(g,x-cw/2,y-ch/2,cw,ch,'evolution');
      const ownedEvos=UNLOCKS.filter(u=>u.slot==='evolution'&&this.owned(u.id)).length;this.evolutionShortcut={x,y,w:cw,h:ch};
      this.drawShipStats(2,'Evolutions',`${ownedEvos}/2 OWNED → EVOLVE`,x,y,cw,ch,Number((look.palette??'palette.0').split('.')[1]),metal.gold);
      text(this,w/2,h-34,'Owned evolutions appear as level-up cards in runs',w<650?10:12,'#acbdce').setOrigin(.5);
    }
    if (this.note) text(this, w / 2, h - 16, this.note, 12, css(metal.light)).setOrigin(0.5);
    if (this.showRuns) this.drawRuns(w, h);
    versionStamp(this);
  }

  private drawEvolution(w:number,h:number):void{
    const gap=12,cw=Math.min(400,(w-40-gap)/2),ch=h-154,y=104+ch/2;
    for(const build of[0,1] as const){
      const u=UNLOCKS.find(u=>u.slot==='evolution'&&u.index===build)!,owned=this.owned(u.id),armed=this.armed===u.id;
      const x=w/2+(build===0?-1:1)*(cw+gap)/2,g=this.add.graphics();
      metalPanel(g,x-cw/2,y-ch/2,cw,ch,'evolution');
      const status=this.busy?'WORKING…':owned?'OWNED · OFFERED IN RUNS':armed?'TAP AGAIN TO BUY':String(this.priceOf(u))+' BANK CREDITS';
      this.drawShipStats(build?4:2,u.name,status,x,y-18,cw,ch-36,Number((loadSave().look?.palette??'palette.0').split('.')[1]),metal.gold);
      const req=build?[['MISSILES',TUNE.missileCruiser.minMissiles],['MINES',TUNE.missileCruiser.minMines]]:[['TURRETS',TUNE.battlecruiser.minTurrets],['GUNS',TUNE.battlecruiser.minGuns]];
      req.forEach(([label,count],i)=>{const sx=x-cw/2+12+i*cw/2,sy=y+ch/2-35;text(this,sx,sy,String(label)+' '+count,cw<200?8:10,metal.muted);for(let n=0;n<Number(count);n++)g.fillStyle(metal.gold,.85).fillRect(sx+n*11,sy+13,7,4);});
      this.builds.push({u,x,y,w:cw,h:ch});
    }
    // Run levels (owner, 19-20 November 2026): every owned evolution is offered as a gold level-up
    // card once its requirements are met; there is nothing to equip.
    text(this,w/2,h-35,'IN MATCH · A GOLD LEVEL-UP CARD ONCE THE REQUIREMENTS ARE MET',w<650?9:11,'#d5c197').setOrigin(.5);
    text(this,w/2,h-17,this.note||'Unlock permanently; owned evolutions are offered automatically',w<650?9:11,this.note?'#ffd98a':'#adc2d0').setOrigin(.5);
  }

  private drawShipStats(chassis:number,name:string,status:string,x:number,y:number,w:number,h:number,palette:number,colour:number):void{
    const left=x-w/2+10,top=y-h/2,compact=h<160,row=compact?11:h<240?13:20,statsTop=top+h-(compact?26:30)-row*5,g=this.add.graphics(),small=w<160;
    text(this,x,top+(compact?11:15),name,compact?12:small?11:16,css(metal.light)).setOrigin(.5);
    const artH=Math.max(20,statsTop-top-(compact?30:40));
    const artY=top+(compact?22:28);
    g.fillStyle(0x11151a,.76).fillRoundedRect(left,artY,w-20,artH,3);
    g.lineStyle(1,metal.seam,.65).lineBetween(left+5,artY+artH,left+w-25,artY+artH);
    shipPreview(this,chassis,palette,x,artY+artH/2,w-24,artH,{spin:true,relative:true,relativeFloor:h<240?.83:.66});
    shipStatBars(chassis,TUNE).forEach((stat,i)=>{
      const sy=statsTop+i*row;
      text(this,left,sy,stat.label,compact?8:small?8:10,'#9fb7c8');
      text(this,x+w/2-10,sy,stat.display,compact?8:small?8:10,css(metal.light)).setOrigin(1,0);
      g.fillStyle(metal.seam,.9).fillRect(left,sy+row-(compact?1:4),w-20,compact?1:2);
      g.fillStyle(colour,.85).fillRect(left,sy+row-(compact?1:4),(w-20)*stat.fill,compact?1:2);
    });
    text(this,x,top+h-14,status,small?9:11,css(colour)).setOrigin(.5);
  }

  /** Run history (the Run history unlock): the last ten runs, newest first. */
  private drawRuns(w: number, h: number): void {
    const pw = Math.min(520, w - 40);
    const ph = Math.min(300, h - 70);
    const x = w / 2 - pw / 2;
    const y = h / 2 - ph / 2 + 10;
    const g = this.add.graphics();
    g.fillStyle(0x050b15, 0.7);
    g.fillRect(0, 0, w, h);
    metalPanel(g, x, y, pw, ph, 'standard');
    text(this, w / 2, y + 16, 'RUN HISTORY  (tap to close)', 13).setOrigin(0.5);
    const runs = loadSave().runs ?? [];
    if (!runs.length) text(this, w / 2, y + ph / 2, 'No runs yet', 12, '#8fa2c8').setOrigin(0.5);
    const line = Math.min(24, (ph - 40) / 10);
    runs.forEach((r, i) => {
      const t = new Date(r.at);
      const when = `${String(t.getMonth() + 1).padStart(2, '0')}/${String(t.getDate()).padStart(2, '0')} ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
      const time = `${Math.floor(r.seconds / 60)}:${String(r.seconds % 60).padStart(2, '0')}`;
      const s = `${when}   ${r.planet === 'alpha' ? 'Planet A' : 'Planet B'}   ${r.outcome === 'extracted' ? 'EXTRACTED' : 'DESTROYED'}   ${r.outcome === 'extracted' ? '+' : '-'}${r.salvage} salvage   ${r.kills} KO   ${time}`;
      text(this, x + 14, y + 38 + i * line, s, 11, r.outcome === 'extracted' ? '#7fe9ff' : '#ff9a8a').setOrigin(0, 0.5);
    });
  }

  private async tapCard(u: Unlock): Promise<void> {
    if (this.owned(u.id)) {
      this.armed = null;
      if (u.slot === 'evolution') {
        this.note = `${u.name} is yours: it appears as a level-up card in runs`;
      } else if (u.slot === 'qol') {
        this.showRuns = true;
      } else {
        const look = { ...(loadSave().look ?? {}) };
        // Ship and palette always have one choice (tapping the current one keeps it); others toggle.
        if (u.slot === 'ship' || u.slot === 'palette') look[u.slot] = u.id;
        else if (look[u.slot] === u.id) delete look[u.slot];
        else look[u.slot] = u.id;
        writeSave({ look });
        this.note = look[u.slot] ? (u.slot === 'ship' ? `Flying the ${u.name} next run` : `${u.name} equipped`) : `${u.name} removed`;
      }
      this.layout();
      return;
    }
    const price = this.priceOf(u);
    if (price === null) return;
    if (this.credits !== null && this.credits < price) {
      this.armed = null;
      this.note = `${u.name} needs ${price - this.credits} more credits`;
      this.layout();
      return;
    }
    if (this.armed !== u.id) {
      this.armed = u.id;
      this.note = `Tap again to buy ${u.name} for ${price} credits`;
      this.layout();
      return;
    }
    this.armed = null;
    this.busy = true;
    this.note = 'Buying…';
    this.layout();
    const r = await buyUnlock(u.id);
    this.busy = false;
    if ('error' in r) this.note = r.error;
    else {
      this.credits = r.balance;
      this.unlocks = r.unlocks;
      // Wear it straight away (except quality-of-life items, which just work).
      if (u.slot !== 'qol'&&u.slot!=='evolution') writeSave({ look: { ...(loadSave().look ?? {}), [u.slot]: u.id } });
      this.note = u.slot==='evolution'?`${u.name} unlocked · tap to equip`:`${u.name} bought`;
    }
    if (this.scene.isActive()) this.layout();
  }

  update(): void {
    if(menuScreenLeaving(this)){intents.drainTaps();return;}
    if (intents.consume('pause')) {
      leaveMenuScreen(this,()=>this.scene.start('menu'));
      return;
    }
    for (const t of intents.drainTaps()) {
      const review = this.reviewButton;
      if (Math.abs(t.x - review.x) <= review.w / 2 && Math.abs(t.y - review.y) <= review.h / 2) {
        this.scene.start('rig-review'); return;
      }
      if (this.showRuns) {
        this.showRuns = false;
        this.layout();
        return;
      }
      const tab = this.tabs.find((b) => Math.abs(t.x - b.x) <= b.w / 2 && Math.abs(t.y - b.y) <= b.h / 2);
      if (tab) {
        openTab = tab.index;
        this.armed = null;
        this.note = '';
        this.layout();
        return;
      }
      const b = this.backButton;
      if (Math.abs(t.x - b.x) <= b.w / 2 && Math.abs(t.y - b.y) <= b.h / 2) {
        leaveMenuScreen(this,()=>this.scene.start('menu'));
        return;
      }
      if(this.busy)continue;
      const shortcut=this.evolutionShortcut;if(shortcut&&Math.abs(t.x-shortcut.x)<=shortcut.w/2&&Math.abs(t.y-shortcut.y)<=shortcut.h/2){openTab=TABS.findIndex(t=>t.label==='EVOLVE');this.armed=null;this.note='';this.layout();return;}
      const build=this.builds.find(b=>Math.abs(t.x-b.x)<=b.w/2&&Math.abs(t.y-b.y)<=b.h/2);if(build){void this.tapCard(build.u);return;}
      if (this.busy) continue;
      const c = this.cards.find((c) => Math.abs(t.x - c.x) <= c.w / 2 && Math.abs(t.y - c.y) <= c.h / 2);
      if (c) void this.tapCard(c.u);
    }
  }
}
