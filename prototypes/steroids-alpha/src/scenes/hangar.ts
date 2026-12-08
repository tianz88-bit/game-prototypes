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
import { fitCamera, text, versionStamp } from './common';
import { loadSave, writeSave } from '../save';
import { menuButtonFace, menuIce } from '../render/menuArt';
import { css, metal, metalPanel } from '../render/ui';
import { TUNE } from '../../sim/tune';
import { UNLOCKS, selectedFighter, evolutionBuild, effectiveOwned, unclaimedLegacy, unlockPrice } from '../../sim/unlocks';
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
    const compact=intents.touch||h<480,tabH=compact?44:34,subH=compact?44:28;
    const tabY=50+tabH/2,subY=50+tabH+3+subH/2;
    const rail=this.add.graphics();
    rail.lineStyle(1,metal.seam,.85).lineBetween(20,48,w-20,48);
    text(this, w / 2, 26, 'HANGAR', w<900?16:24, css(metal.light)).setOrigin(0.5);
    // Credits on the right, always in view, with where they come from.
    text(this, w - 24, 20, `${this.credits ?? '…'} CR`, w<900?14:16, '#ffd98a').setOrigin(1, 0.5);
    text(this, w - 24, 37, 'warp out with minerals to earn', 9, metal.muted).setOrigin(1, 0.5);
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
      const y = tabY;
      const on = i === openTab;
      const zone={index:i,label:t.label,x,y,w:tw,h:tabH};
      menuButtonFace(rail,zone,on?'selected':'utility');
      text(this,x,y,t.label,13,on?'#f0fbff':metal.muted).setOrigin(.5).setLetterSpacing(.8);
      return zone;
    });
    // Sub-tabs: a row of smaller chips under the tab (not shown when a tab has only one).
    const subs = TABS[openTab].subs;
    this.subTabs = [];
    if (subs.length > 1) {
      const sw = Math.min(120, (w - 40 - 6 * (subs.length - 1)) / subs.length), sLeft = (w - (sw * subs.length + 6 * (subs.length - 1))) / 2;
      this.subTabs = subs.map((t, i) => {
        const x=sLeft+i*(sw+6)+sw/2,y=subY,on=i===openSub[openTab];
        const zone={index:i,label:t.label,x,y,w:sw,h:subH};
        menuButtonFace(rail,zone,on?'selected':'utility');
        text(this,x,y,t.label,sw<55?8:sw<80?9:10,on?'#ffffff':metal.muted).setOrigin(.5);
        if(on)rail.fillStyle(t.label==='EVOLUTIONS'?metal.gold:menuIce,.85).fillRect(x-sw/2+6,y+subH/2-4,sw-12,2);
        return zone;
      });
    }
    // The open sub-tab's items, large cards.
    this.builds=[];this.cards=[];
    const contentTop=(subs.length>1?subY+subH/2:tabY+tabH/2)+10;
    if(openTab===0&&openSub[0]===1){this.drawEvolution(w,h,contentTop);if (this.note) text(this, w / 2, h - 16, this.note, 12, '#ffd98a').setOrigin(0.5);versionStamp(this);return;}
    const items = subs[openSub[openTab]].items;
    const shipTab = openTab === 0;
    const visualTab = shipTab || (openTab === 1 && openSub[1] === 0);
    const cols = Math.min(4, Math.max(1, items.length));
    const cw = Math.min(shipTab ? 270 : 250, (w - 40 - gap * (cols - 1)) / cols);
    const showcase=!compact&&w>=800&&openTab===1&&[1,4].includes(openSub[1]);
    const ch=shipTab?Math.min(430,h-contentTop-44):visualTab?Math.min(270,h-contentTop-54):showcase?Math.min(202,h-contentTop-54):Math.max(44,Math.min(84,(h-contentTop-50)/2-gap));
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
        else if(showcase){
          const wellTop=y-ch/2+12,wellH=ch-68;
          g.fillStyle(0x111d26,.94).fillRoundedRect(x-cw/2+12,wellTop,cw-24,wellH,5);
          g.lineStyle(1,0x435d6b,.65).strokeRoundedRect(x-cw/2+12,wellTop,cw-24,wellH,5);
          drawUnlockEmblem(g,u,x,wellTop+wellH/2,Math.min(92,wellH*.82));
        }else drawUnlockEmblem(g,u,x-cw/2+(cw<175?25:32),y,Math.min(cw<175?36:48,ch-18));
        const price = this.priceOf(u);
        const status = equipped ? (u.slot === 'ship' ? 'FLYING' : 'EQUIPPED') : armed ? 'Tap again to buy' : owned ? (u.slot === 'qol' ? 'OWNED · tap to view' : u.slot === 'ship' ? 'OWNED · tap to fly' : 'OWNED · tap to wear') : price === 0 ? 'FREE (old tint)' : this.priceLine(u, price);
        const artCard=visualTab||showcase;
        const small = cw < (artCard ? 160 : 210);
        text(this, artCard ? x-cw/2+14 : x-cw/2+(cw<175?50:64), artCard ? y+ch/2-38 : y-10, u.name, small ? 11 : 15, '#e8f0ff').setOrigin(0, 0.5);
        text(this, artCard ? x-cw/2+14 : x-cw/2+(cw<175?50:64), artCard ? y+ch/2-17 : y+11, status, cw<175 ? 9 : small ? 10 : 12, equipped || armed ? '#eff5f8' : metal.muted).setOrigin(0, 0.5);
        this.cards.push({ u, x, y, w: cw, h: ch });
      }
    });
    const hint = shipTab ? 'The ship you fly next run. Evolutions: see the EVOLUTIONS tab.' : openTab === 1 ? 'Looks only: no effect on how your ship flies or fights.' : '';
    if (this.note) text(this, w / 2, h - 16, this.note, 12, '#ffd98a').setOrigin(0.5);
    else if (hint) text(this, w / 2, h - 16, hint, w<650?10:11, '#acbdce').setOrigin(0.5);
    if (this.showRuns) this.drawRuns(w, h);
    versionStamp(this);
  }

  private drawEvolution(w:number,h:number,top=104):void{
    const gap=12,cw=Math.min(400,(w-40-gap)/2),ch=h-top-50,y=top+ch/2;
    for(const build of[0,1] as const){
      const u=UNLOCKS.find(u=>u.slot==='evolution'&&u.index===build)!,owned=this.owned(u.id),armed=this.armed===u.id;
      const x=w/2+(build===0?-1:1)*(cw+gap)/2,g=this.add.graphics();
      metalPanel(g,x-cw/2,y-ch/2,cw,ch,'evolution');
      const status=this.busy?'WORKING…':owned?'OWNED · OFFERED IN RUNS':armed?'TAP AGAIN TO BUY':this.priceLine(u,this.priceOf(u)).toUpperCase();
      this.drawShipStats(build?4:2,u.name,status,x,y-18,cw,ch-36,Number((loadSave().look?.palette??'palette.0').split('.')[1]),metal.gold);
      const req=build?[['MISSILES',TUNE.missileCruiser.minMissiles],['MINES',TUNE.missileCruiser.minMines]]:[['TURRETS',TUNE.battlecruiser.minTurrets],['GUNS',TUNE.battlecruiser.minGuns]];
      req.forEach(([label,count],i)=>{const sx=x-cw/2+12+i*cw/2,sy=y+ch/2-35;text(this,sx,sy,String(label)+' '+count,cw<200?8:10,metal.muted);for(let n=0;n<Number(count);n++)g.fillStyle(metal.gold,.85).fillRect(sx+n*11,sy+13,7,4);});
      this.builds.push({u,x,y,w:cw,h:ch});
    }
    // Run levels (owner, 19-20 November 2026): every owned evolution is offered as a gold level-up
    // card once its requirements are met; there is nothing to equip.
    if(!this.note)text(this,w/2,h-17,'Unlock once here. In a run, meet the requirements and a gold level-up card evolves you.',w<650?9:11,'#d5c197').setOrigin(.5);
  }

  private drawShipStats(chassis:number,name:string,status:string,x:number,y:number,w:number,h:number,palette:number,colour:number):void{
    // Short, wide cards (phones in landscape): art on the left, stats on the right, so the ship stays big.
    if(h<300&&w>=230){this.drawShipStatsSide(chassis,name,status,x,y,w,h,palette,colour);return;}
    const left=x-w/2+10,top=y-h/2,compact=h<160,row=compact?11:h<240?13:20,statsTop=top+h-(compact?26:30)-row*5,g=this.add.graphics(),small=w<160;
    text(this,x,top+(compact?11:15),name,compact?12:small?11:16,css(metal.light)).setOrigin(.5);
    const artH=Math.max(20,statsTop-top-(compact?30:40));
    const artY=top+(compact?22:28);
    g.fillStyle(0x11151a,.76).fillRoundedRect(left,artY,w-20,artH,3);
    g.lineStyle(1,metal.seam,.65).lineBetween(left+5,artY+artH,left+w-25,artY+artH);
    shipPreview(this,chassis,palette,x,artY+artH/2,w-24,artH,{spin:true,relative:true,relativeFloor:h<240?.83:.66});
    // One line per stat: label, a bar, then the value, so bars never run through the text.
    const size=compact||small?8:10,labelW=compact||small?42:58,valueW=compact||small?30:42,barW=Math.max(10,w-20-labelW-valueW),barH=compact?3:4;
    shipStatBars(chassis,TUNE).forEach((stat,i)=>{
      const sy=statsTop+i*row+row/2;
      text(this,left,sy,stat.label,size,'#9fb7c8').setOrigin(0,.5);
      text(this,x+w/2-10,sy,stat.display,size,css(metal.light)).setOrigin(1,.5);
      g.fillStyle(metal.seam,.9).fillRect(left+labelW,sy-barH/2,barW,barH);
      g.fillStyle(colour,.85).fillRect(left+labelW,sy-barH/2,barW*stat.fill,barH);
    });
    text(this,x,top+h-14,status,small?9:11,css(colour)).setOrigin(.5);
  }

  private drawShipStatsSide(chassis:number,name:string,status:string,x:number,y:number,w:number,h:number,palette:number,colour:number):void{
    const left=x-w/2+10,top=y-h/2,g=this.add.graphics(),artW=Math.round((w-20)*.42),artTop=top+26,artH=h-26-26;
    text(this,x,top+13,name,13,css(metal.light)).setOrigin(.5);
    g.fillStyle(0x111d26,.94).fillRoundedRect(left,artTop,artW,artH,4);
    g.lineStyle(1,0x435d6b,.65).strokeRoundedRect(left,artTop,artW,artH,4);
    shipPreview(this,chassis,palette,left+artW/2,artTop+artH/2,artW-6,artH-6,{spin:true,relative:true,relativeFloor:.83});
    const sx=left+artW+8,sw=x+w/2-10-sx,rows=shipStatBars(chassis,TUNE),row=Math.min(20,artH/rows.length),barW=sw,y0=artTop+(artH-row*rows.length)/2;
    rows.forEach((stat,i)=>{
      const sy=y0+i*row+row/2;
      const size=row>=17?10:9,by=sy+row*.27;
      text(this,sx,sy-2,stat.label,size,'#aec5d1').setOrigin(0,.5);
      text(this,x+w/2-10,sy-2,stat.display,size,css(metal.light)).setOrigin(1,.5);
      g.fillStyle(0x1e2a34,1).fillRect(sx,by,barW,2);
      g.fillStyle(colour===metal.gold?metal.gold:menuIce,.74).fillRect(sx,by,barW*stat.fill,2);
    });
    text(this,x,top+h-13,status,10,css(colour)).setOrigin(.5);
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
      this.note = u.slot==='evolution'?`${u.name} unlocked · offered in runs`:`${u.name} bought`;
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
