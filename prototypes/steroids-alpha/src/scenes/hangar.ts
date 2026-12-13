import { SLOTS } from '../../sim/weapons';
import { leaveMenuScreen, menuScreenLeaving, revealMenuScreen } from '../render/menuTransition';
import { drawUnlockEmblem } from '../render/flightIndicators';
import { shipPreview } from '../render/shipPreview';
import {shipStatBars} from '../render/hangarStats';
// Hangar: buy permanent ship/evolution/cosmetic unlocks with banked credits and equip the next mission. Buying takes two taps (tap, then tap again to confirm); the
// server sets the price and checks the balance. Equipping is saved locally and sent on drop-in,
// where the server shows only what the account owns. Placeholder look: Phaser canvas only.
import Phaser from 'phaser';
import { logicalSize } from '../base';
import { intents } from '../input/intents';
import { fitCamera, text, titleType, versionStamp } from './common';
import { loadSave, writeSave } from '../save';
import { css, metal, metalPanel, turntable } from '../render/ui';
import { TUNE } from '../../sim/tune';
import { UNLOCKS, selectedFighter, equippedBuilds, effectiveOwned, unclaimedLegacy, unlockPrice } from '../../sim/unlocks';
import type { Unlock } from '../../sim/unlocks';
import { buyUnlock, ensureAccount } from '../net/account';

/**
 * Three tabs (owner, 8 December 2026: "improve the shops"): SHIPS (fighters, evolutions), STYLE
 * (every cosmetic, one sub-tab per kind) and EXTRAS. Each tab's sub-tabs sit in a row under it.
 */
const TABS: { label: string; subs: { label: string; items: string[] }[] }[] = [
  { label: 'SHIPS', subs: [
    { label: 'FIGHTERS', items: ['ship.sparrow', 'ship.scrappy', 'ship.interceptor'] },
    { label: 'EVOLUTIONS', items: [] },
  ] },
  { label: 'STYLE', subs: [
    { label: 'PALETTES', items: ['palette.0', 'palette.1', 'palette.2', 'palette.3'] },
    { label: 'FLAMES', items: ['flame.green', 'flame.violet', 'flame.white', 'flame.red'] },
    { label: 'SHIELDS', items: ['shield.green', 'shield.gold', 'shield.pink'] },
    { label: 'KILL FX', items: ['killfx.nova'] },
    { label: 'BADGES', items: ['badge.crown', 'badge.spark', 'badge.skull'] },
    { label: 'NAMES', items: ['tag.gold', 'tag.mint', 'tag.rose'] },
  ] },
  { label: 'EXTRAS', subs: [{ label: 'EXTRAS', items: ['runlog'] }] },
];
/** The open tab and sub-tab per tab, kept while the game is open (back to the menu and in again). */
let openTab = 0;
const openSub = [0, 0, 0];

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
  backButton = { x: 0, y: 0, w: 0, h: 0 };
  tabs: { index: number; label: string; x: number; y: number; w: number; h: number }[] = [];
  subTabs: { index: number; label: string; x: number; y: number; w: number; h: number }[] = [];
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
    if (data?.tab === 'evolution') { openTab = 0; openSub[0] = 1; }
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
    return unlockPrice(u, TUNE, this.unlocks);
  }

  /** A price line: what it costs, and how far off it is when the account cannot afford it yet. */
  private priceLine(u: Unlock, price: number | null): string {
    if (price === null) return '';
    const first = u.slot === 'ship' && price === TUNE.unlockPrices.firstShip && price < TUNE.unlockPrices.ship ? ' · first ship' : '';
    if (this.credits !== null && this.credits < price) return `${price} CR · need ${price - this.credits}${first}`;
    return `${price} credits${first}`;
  }

  private layout(): void {
    for (const child of this.children.list.slice()) child.destroy();
    fitCamera(this);
    const { w, h } = logicalSize();
    this.add.rectangle(w / 2, h / 2, w, h, metal.backdrop);
    const rail=this.add.graphics();
    rail.lineStyle(1,metal.seam,.85).lineBetween(20,48,w-20,48);
    titleType(text(this, w / 2, 26, 'HANGAR', w<900?18:25, '#ffac67')).setOrigin(0.5);
    // Credits on the right, always in view, with where they come from.
    text(this, w - 24, 20, `${this.credits ?? '…'} CR`, w<900?14:16, '#dfe4e9').setOrigin(1, 0.5);
    text(this, w - 24, 37, 'Bank minerals on warp out', 9, metal.muted).setOrigin(1, 0.5);
    this.backButton = { x: 20 + 50, y: 26, w: 100, h: 32 };
    metalPanel(rail, 20, 10, 100, 32);
    text(this, 70, 26, 'BACK', 13).setOrigin(0.5);

    const savedLook = loadSave().look ?? {};
    const look = { ...savedLook, ship: selectedFighter(savedLook, this.unlocks).id };
    const gap = 8;
    // Tabs: SHIPS, STYLE, EXTRAS.
    const tw = Math.min(170, (w - 40 - gap * (TABS.length - 1)) / TABS.length);
    const tLeft = (w - (tw * TABS.length + gap * (TABS.length - 1))) / 2;
    this.tabs = TABS.map((t, i) => {
      const x = tLeft + i * (tw + gap) + tw / 2;
      const y = 70;
      const on = i === openTab;
      if(on){
        metalPanel(rail,x-tw/2,y-16,tw,32,'standard');
        rail.fillStyle(0xff8835,.17).fillRect(x-tw/2+5,y-11,tw-10,22);
        rail.fillStyle(0xff8835).fillRect(x-tw/2+10,y+12,tw-20,3);
      }
      text(this, x, y, t.label, 15, on ? '#ffffff' : metal.muted).setOrigin(0.5);
      return { index: i, label: t.label, x, y, w: tw, h: 32 };
    });
    // Sub-tabs: a row of smaller chips under the tab (not shown when a tab has only one).
    const subs = TABS[openTab].subs;
    this.subTabs = [];
    if (subs.length > 1) {
      const sw = Math.min(120, (w - 40 - 6 * (subs.length - 1)) / subs.length), sLeft = (w - (sw * subs.length + 6 * (subs.length - 1))) / 2;
      this.subTabs = subs.map((t, i) => {
        const x = sLeft + i * (sw + 6) + sw / 2, y = 106, on = i === openSub[openTab];
        rail.lineStyle(1,metal.seam).lineBetween(x-sw/2,y+10,x+sw/2,y+10);
        text(this, x, y, t.label, sw < 80 ? 10 : 12, on ? '#ffffff' : metal.muted).setOrigin(0.5);
        if (on) rail.fillStyle(t.label==='EVOLUTIONS'?metal.gold:0xff9043,.98).fillRect(x - sw / 2 + 8, y + 10, sw - 16, 2);
        return { index: i, label: t.label, x, y, w: sw, h: 24 };
      });
    }
    // The open sub-tab's items, large cards.
    this.builds=[];this.cards=[];
    const contentTop = subs.length > 1 ? 128 : 104;
    if(openTab===0&&openSub[0]===1){this.drawEvolution(w,h,contentTop);if (this.note) text(this, w / 2, h - 16, this.note, 12, '#dfe4e9').setOrigin(0.5);versionStamp(this);return;}
    const items = subs[openSub[openTab]].items;
    const shipTab = openTab === 0;
    const visualTab = shipTab || (openTab === 1 && openSub[1] === 0);
    const cols = Math.min(4, Math.max(1, items.length));
    const cw = Math.min(shipTab ? 270 : 250, (w - 40 - gap * (cols - 1)) / cols);
    // Emblem cards (flames, shields, kill FX, badges, names, extras) grow into tall cards with a big emblem
    // when the screen has room for every row; short screens keep the compact strip.
    const rows = Math.ceil(items.length / cols);
    const tallRoom = (h - contentTop - 54) / rows - gap * (rows - 1);
    const tall = !visualTab && tallRoom >= 150 && cw >= 150;
    const ch = shipTab ? Math.min(430, h - contentTop - 44) : visualTab ? Math.min(270, h - contentTop - 54) : tall ? Math.min(230, tallRoom) : Math.min(84, (h - contentTop - 50) / 2 - gap);
    const top = contentTop;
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
          const price=this.priceOf(u),status=equipped?'FLYING':armed?'Tap again to buy':owned?'Tap to fly':this.priceLine(u,price);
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
        else if (tall) drawUnlockEmblem(g,u,x,y-ch/2+(ch-60)/2+6,Math.min(cw-70,ch-100,112));
        else drawUnlockEmblem(g,u,x-cw/2+(cw<175?25:32),y,Math.min(cw<175?36:48,ch-18));
        const price = this.priceOf(u);
        const status = equipped ? (u.slot === 'ship' ? 'FLYING' : 'EQUIPPED') : armed ? 'Tap again to buy' : owned ? (u.slot === 'qol' ? 'OWNED · tap to view' : u.slot === 'ship' ? 'OWNED · tap to fly' : 'OWNED · tap to wear') : price === 0 ? 'FREE (old tint)' : this.priceLine(u, price);
        const below = visualTab || tall;
        const small = cw < (below ? 160 : 210);
        text(this, below ? x-cw/2+14 : x-cw/2+(cw<175?50:64), below ? y+ch/2-38 : y-10, u.name, small ? 11 : 15, '#e8f0ff').setOrigin(0, 0.5);
        text(this, below ? x-cw/2+14 : x-cw/2+(cw<175?50:64), below ? y+ch/2-17 : y+11, status, cw<175 ? 9 : small ? 10 : 12, equipped || armed ? '#eff5f8' : metal.muted).setOrigin(0, 0.5);
        this.cards.push({ u, x, y, w: cw, h: ch });
      }
    });
    const hint = shipTab ? 'Select your fighter for the next run.' : openTab === 1 ? 'Looks only: no effect on how your ship flies or fights.' : '';
    if (this.note) text(this, w / 2, h - 16, this.note, 12, '#dfe4e9').setOrigin(0.5);
    else if (hint) text(this, w / 2, h - 16, hint, w<650?10:11, '#acbdce').setOrigin(0.5);
    if (this.showRuns) this.drawRuns(w, h);
    versionStamp(this);
  }

  private drawEvolution(w:number,h:number,top=104):void{
    const gap=14,cw=Math.min(410,(w-40-gap)/2),ch=Math.min(510,h-top-50),y=top+ch/2;
    const equipped=equippedBuilds(this.unlocks,loadSave().disabledEvolutions);
    for(const build of[0,1] as const){
      const u=UNLOCKS.find(u=>u.slot==='evolution'&&u.index===build)!,owned=this.owned(u.id),armed=this.armed===u.id;
      const x=w/2+(build===0?-1:1)*(cw+gap)/2,g=this.add.graphics();
      const active=equipped.includes(build);
      metalPanel(g,x-cw/2,y-ch/2,cw,ch,active?'evolution':'standard');
      if(active)g.fillStyle(metal.gold).fillRoundedRect(x-cw/2+8,y-ch/2, cw-16,3,1);
      const status=this.busy?'WORKING…':owned?(active?'EQUIPPED  ·  TAP TO REMOVE':'+   EQUIP'):armed?'TAP AGAIN TO BUY':this.priceLine(u,this.priceOf(u)).toUpperCase();
      this.drawShipStats(build?4:2,u.name,status,x,y-24,cw,ch-48,Number((loadSave().look?.palette??'palette.0').split('.')[1]),active?metal.gold:metal.steel);
      const kit=build?'1 cannon  +  '+TUNE.missileCruiser.capacity+' missiles':'4 cannons  +  2 deck turrets';
      text(this,x,y+ch/2-39,kit,cw<260?9:11,'#e1edfa').setOrigin(.5);
      const req=build?[['ALT',TUNE.missileCruiser.minMissiles],['DEPLOY',TUNE.missileCruiser.minMines]]:[['DEFENSE',TUNE.battlecruiser.minTurrets],['PRIMARY',TUNE.battlecruiser.minGuns]];
      req.forEach(([label,count],i)=>{const sx=x-cw/2+12+i*cw/2,sy=y+ch/2-28;text(this,sx,sy,String(label)+' LV '+count,cw<200?10:12,metal.muted);for(let n=0;n<Number(count);n++)g.fillStyle(SLOTS[build?[1,3][i]:[2,0][i]].colour,.95).fillRect(sx+n*11,sy+13,7,4);});
      this.builds.push({u,x,y,w:cw,h:ch});
    }
    if(!this.note)text(this,w/2,y+ch/2+28,'Equip any combination. Reach the levels shown to draw a gold card.\nCruisers switch to fixed guns, missiles, deck turrets and mines.',w<650?9:11,metal.muted).setOrigin(.5).setAlign('center');
  }

  private drawShipStats(chassis:number,name:string,status:string,x:number,y:number,w:number,h:number,palette:number,colour:number):void{
    // Short, wide cards (phones in landscape): art on the left, stats on the right, so the ship stays big.
    if(h<300&&w>=230){this.drawShipStatsSide(chassis,name,status,x,y,w,h,palette,colour);return;}
    const left=x-w/2+10,top=y-h/2,compact=h<160,row=compact?11:h<240?13:20,statsTop=top+h-(compact?26:30)-row*5,g=this.add.graphics(),small=w<160;
    titleType(text(this,x,top+(compact?11:15),name.toUpperCase(),compact?12:small?11:16,css(metal.light))).setOrigin(.5);
    const artH=Math.max(20,statsTop-top-(compact?30:40));
    const artY=top+(compact?22:28);
    turntable(g,left,artY,w-20,artH);
    g.lineStyle(1,metal.seam,.65).lineBetween(left+5,artY+artH,left+w-25,artY+artH);
    shipPreview(this,chassis,palette,x,artY+artH/2,w-24,artH,{spin:true,relative:true,relativeFloor:h<240?.83:.66});
    // One line per stat: label, a bar, then the value, so bars never run through the text.
    const size=compact||small?10:12,labelW=compact||small?42:58,valueW=compact||small?30:42,barW=Math.max(10,w-20-labelW-valueW),barH=compact?3:4;
    shipStatBars(chassis,TUNE).forEach((stat,i)=>{
      const sy=statsTop+i*row+row/2;
      text(this,left,sy,stat.label,size,'#9fb7c8').setOrigin(0,.5);
      text(this,x+w/2-10,sy,stat.display,size,css(metal.light)).setOrigin(1,.5);
      g.fillStyle(metal.seam,.9).fillRect(left+labelW,sy-barH/2,barW,barH);
      g.fillStyle(metal.steel,.85).fillRect(left+labelW,sy-barH/2,barW*stat.fill,barH);
    });
    text(this,x,top+h-14,status,small?9:12,css(colour)).setOrigin(.5);
  }

  private drawShipStatsSide(chassis:number,name:string,status:string,x:number,y:number,w:number,h:number,palette:number,colour:number):void{
    const left=x-w/2+10,top=y-h/2,g=this.add.graphics(),artW=Math.round((w-20)*.42),artTop=top+23,artH=h-42;
    titleType(text(this,x,top+13,name.toUpperCase(),13,css(metal.light))).setOrigin(.5);
    turntable(g,left,artTop,artW,artH);
    shipPreview(this,chassis,palette,left+artW/2,artTop+artH/2,artW-6,artH-6,{spin:true,relative:true,relativeFloor:.83});
    const sx=left+artW+8,sw=x+w/2-10-sx,rows=shipStatBars(chassis,TUNE),row=Math.min(20,artH/rows.length),labelW=44,valueW=34,barW=Math.max(8,sw-labelW-valueW),y0=artTop+(artH-row*rows.length)/2;
    rows.forEach((stat,i)=>{
      const sy=y0+i*row+row/2;
      text(this,sx,sy,stat.label,10,'#9fb7c8').setOrigin(0,.5);
      text(this,x+w/2-10,sy,stat.display,10,css(metal.light)).setOrigin(1,.5);
      g.fillStyle(metal.seam,.9).fillRect(sx+labelW,sy-1.5,barW,3);
      g.fillStyle(metal.steel,.85).fillRect(sx+labelW,sy-1.5,barW*stat.fill,3);
    });
    text(this,x,top+h-9,status,10,css(colour)).setOrigin(.5);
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
        const disabled=new Set(loadSave().disabledEvolutions ?? []);
        if(!disabled.delete(u.id))disabled.add(u.id);
        writeSave({disabledEvolutions:[...disabled]});
        this.note = '';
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
      this.note = `${u.name} needs ${price - this.credits} more credits: warp out with minerals to earn them`;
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
      this.note = u.slot==='evolution'?`${u.name} unlocked · equipped`:`${u.name} bought`;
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
      if (this.showRuns) {
        this.showRuns = false;
        this.layout();
        return;
      }
      const tab = this.tabs.find((b) => Math.abs(t.x - b.x) <= b.w / 2 && Math.abs(t.y - b.y) <= b.h / 2);
      const sub = this.subTabs.find((b) => Math.abs(t.x - b.x) <= b.w / 2 && Math.abs(t.y - b.y) <= b.h / 2);
      if (sub) {
        openSub[openTab] = sub.index;
        this.armed = null;
        this.note = '';
        this.layout();
        return;
      }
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
      
      const build=this.builds.find(b=>Math.abs(t.x-b.x)<=b.w/2&&Math.abs(t.y-b.y)<=b.h/2);if(build){void this.tapCard(build.u);return;}
      if (this.busy) continue;
      const c = this.cards.find((c) => Math.abs(t.x - c.x) <= c.w / 2 && Math.abs(t.y - c.y) <= c.h / 2);
      if (c) void this.tapCard(c.u);
    }
  }
}
