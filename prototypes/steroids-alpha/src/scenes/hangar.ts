import { play } from '../audio/sfx';
import { evolutionCard } from '../render/evolutionCard';
import { leaveMenuScreen, menuScreenLeaving, revealMenuScreen } from '../render/menuTransition';
import { shopArt, HangarEffects } from '../render/shopArt';
import { wallet, cr, creditMark, crystalMark, shopAction } from '../render/credits';
import { shipPreview } from '../render/shipPreview';
import {shipStatBars} from '../render/hangarStats';
// Hangar: buy permanent ship/evolution/cosmetic unlocks with banked credits and equip the next mission. A separate confirmation shows the balance after purchase; the
// server sets the price and checks the balance. Equipping is saved locally and sent on drop-in,
// where the server shows only what the account owns.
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
    { label: 'FIGHTERS', items: ['ship.sparrow', 'ship.scrappy', 'ship.interceptor','ship.kestrel','ship.puffin'] },
    { label: 'EVOLUTIONS', items: [] },
  ] },
  { label: 'STYLE', subs: [
    { label: 'PALETTES', items: ['palette.0', 'palette.1', 'palette.2', 'palette.3'] },
    { label: 'FLAMES', items: ['flame.green', 'flame.violet', 'flame.white', 'flame.red', 'flame.prismatic'] },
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
  private effects!:HangarEffects;
  private accountRevision=0;
  private confirmAt=0;
  private dialog:{x:number;y:number;w:number;h:number;canBuy:boolean}|null=null;
  private crystals:number|null=null;
  private crystalCounter!:ReturnType<typeof wallet>;
  private receipt:{premium:boolean;from:number;to:number;at:number}|null=null;
  private counter!:ReturnType<typeof wallet>;
  private debit!:Phaser.GameObjects.Text;
  private armed: string | null = null;
  private note = '';
  private busy = false;
  private showRuns = false;

  constructor() {
    super('hangar');
  }

  create(data: { credits?: number | null; unlocks?: string[]; tab?: 'evolution' }): void {
    revealMenuScreen(this);
    this.effects=new HangarEffects(this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>this.effects.clear());
    const revision=++this.accountRevision;
    this.receipt=null;
    this.busy=false;
    this.crystals=null;
    this.credits = data?.credits ?? null;
    this.unlocks = data?.unlocks ?? [];
    if (data?.tab === 'evolution') { openTab = 0; openSub[0] = 1; }
    this.armed = null;
    this.note = '';
    this.showRuns = false;
    this.layout();
    this.game.events.on('dpr', this.layout, this);
    this.game.events.on('inputdevice', this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.game.events.off('dpr', this.layout, this); this.game.events.off('inputdevice', this.layout, this); });
    intents.drainTaps();
    void ensureAccount().then((a) => {
      if (!a || !this.scene.isActive() || revision!==this.accountRevision) return;
      this.crystals=a.crystals??0;
      this.credits = a.balance;
      this.unlocks = a.unlocks;
      this.layout();
    });
  }

  /** Owned: bought, free (Sparrow, the default palette) or converted from a hull tint. */
  private owned(id: string): boolean {
    return effectiveOwned(this.unlocks).has(id);
  }

  /** What an item costs this account now: 0 while a gold or ice tint can be exchanged for a palette. */
  private priceOf(u: Unlock): number | null {
    if (u.slot === 'palette' && unclaimedLegacy(this.unlocks)) return 0;
    return u.crystalPrice ?? unlockPrice(u, TUNE, this.unlocks);
  }

  private countBalance():void {
    const s=this.receipt;
    if(!s)return;
    const elapsed=this.time.now-s.at,t=Math.min(1,Math.max(0,elapsed/900));
    (s.premium?this.crystalCounter:this.counter).update(Math.round(s.to+(s.from-s.to)*(1-t)**2));
    this.debit.setX(s.premium?242:logicalSize().w-166).setOrigin(s.premium?0:1,.5).setColor(s.premium?'#efbcff':'#ff9a72').setText('−'+cr(s.from-s.to)).setVisible(true).setAlpha(Math.min(1,Math.max(0,(1650-elapsed)/420)));
    if(elapsed>=1650){this.receipt=null;this.debit.setVisible(false);}
  }

  private action(u:Unlock,equipped:boolean,x:number,y:number,w:number,height:number):void{
    const owned=this.owned(u.id),price=owned?null:this.priceOf(u);
    const funds=u.crystalPrice?this.crystals:this.credits;
    const short=price!==null&&funds!==null&&price>funds;
    const label=owned?(equipped?(u.slot==='ship'?'FLYING':'EQUIPPED'):u.slot==='qol'?'VIEW RUNS':u.slot==='ship'?'FLY':'EQUIP'):price===0?'CLAIM FREE':'BUY';
    shopAction(this,x,y,w,height,label,price,equipped,short,!!u.crystalPrice&&!owned);
  }

  private epicBadge(x:number,y:number):void {
    const g=this.add.graphics().setDepth(6);
    const plate=[{x,y},{x:x+39,y},{x:x+39,y:y+11},{x:x+34,y:y+16},{x,y:y+16}];
    g.fillStyle(0x412365).fillPoints(plate,true);
    g.lineStyle(1,0xd5a0ff).strokePoints(plate,true);
    text(this,x+19,y+8,'EPIC',10,'#f5deff').setLetterSpacing(1).setOrigin(.5).setDepth(6);
  }

  private purchasePanel(w:number,h:number):void{
    this.dialog=null;
    const u=UNLOCKS.find(item=>item.id===this.armed);
    if(!u)return;
    const price=this.priceOf(u);
    if(price===null)return;
    const x=w/2,y=h/2,pw=Math.min(416,w-32),ph=Math.min(300,h-22);
    const top=y-ph/2,bottom=y+ph/2,g=this.add.graphics();
    g.fillStyle(0x03080e,.86).fillRect(0,0,w,h);
    metalPanel(g,x-pw/2,top,pw,ph,'standard');
    const premium=!!u.crystalPrice;
    const funds=premium?this.crystals:this.credits;
    const after=funds===null?null:funds-price;
    const canBuy=after!==null&&after>=0;
    const heading=canBuy?(price?'CONFIRM PURCHASE':'CLAIM PALETTE'):after===null?'BANK UNAVAILABLE':premium?'MORE CRYSTALS NEEDED':'MORE CREDITS NEEDED';
    text(this,x,top+18,heading,12,canBuy?'#7cf2dc':'#ffaa79').setOrigin(.5).setLetterSpacing(1);
    const epic=u.id==='flame.prismatic';
    titleType(text(this,x,top+43,u.name.toUpperCase(),19)).setOrigin(.5);
    if(epic)this.epicBadge(x-pw/2+24,top+65);
    const look=loadSave().look??{},artH=Math.max(38,ph-187);
    shopArt(this,u,x,top+61+artH/2,pw-42,artH,selectedFighter(look,this.unlocks).index!,Number((look.palette??'palette.0').split('.')[1]),loadSave().name??'',this.effects);
    const detail=after===null?'Reconnect to check your balance':after<0&&premium?cr(-after)+' more crystals required':after<0?'Earn '+cr(-after)+' more credits by banking minerals':price===0?'Exchange your legacy tint':u.slot==='qol'?'Keep your last 10 runs':u.slot==='ship'&&price===TUNE.unlockPrices.firstShip?'First ship price · Equipped after purchase':'Permanent unlock · Equipped after purchase';
    const role=u.id==='ship.puffin'?'90 hull  ·  Short cutters  ·  +50% mined minerals':u.id==='ship.kestrel'?'Siege guns  ·  54 damage every 0.4s':null;
    text(this,x,bottom-108,canBuy&&role?role:detail,12,'#b7c8d1').setOrigin(.5);
    const line=after===null?'—':after<0?cr(funds!)+' available   /   '+cr(price)+' required':cr(funds!)+'   −   '+cr(price)+'   =   '+cr(after)+' left';
    const amount=text(this,x+12,bottom-79,line,18).setOrigin(.5);
    amount.setScale(Math.min(1,(pw-65)/amount.width));
    if(premium)crystalMark(this,x-6-amount.displayWidth/2,bottom-79,24);
    else creditMark(g,x-6-amount.displayWidth/2,bottom-79,21);
    const by=bottom-33,bw=pw/2-22;
    this.dialog={x,y:by,w:bw,h:44,canBuy};
    shopAction(this,x-pw/4,by,bw,41,'CANCEL',null,false);
    shopAction(this,x+pw/4,by,bw,41,this.busy?'BUYING…':!canBuy?'GOT IT':price?'BUY':'CLAIM',canBuy&&!this.busy?price:null,false,false,premium);
  }

  private layout(): void {
    this.effects.clear();
    for (const child of this.children.list.slice()) child.destroy();
    fitCamera(this);
    const { w, h } = logicalSize();
    this.add.rectangle(w / 2, h / 2, w, h, metal.backdrop);
    const rail=this.add.graphics();
    rail.lineStyle(1,metal.seam,.85).lineBetween(20,48,w-20,48);
    titleType(text(this, w / 2, 26, 'HANGAR', w<900?18:25, '#ffac67')).setOrigin(0.5);
    this.crystalCounter=wallet(this,234,4,this.crystals,false,true);
    this.counter=wallet(this,w-18,4,this.credits);
    this.debit=text(this,w-166,24,'',18,'#ff9a72').setOrigin(1,.5).setVisible(false);
    this.countBalance();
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
    if(openTab===0&&openSub[0]===1){this.drawEvolution(w,h,contentTop);if (this.note) text(this, w / 2, h - 16, this.note, 12, '#dfe4e9').setOrigin(0.5);this.purchasePanel(w,h);versionStamp(this);return;}
    const items = subs[openSub[openTab]].items;
    const shipTab = openTab === 0;
    const cols=items.length;
    const cw=Math.min(shipTab?270:250,(w-40-gap*(cols-1))/cols);
    const ch=Math.min(shipTab?430:270,h-contentTop-40);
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
          const foot=ch<185?24:34;
          this.drawShipStats(u.index??0,u.name,x,y-(foot-12)/2,cw,ch-foot+12,Number((look.palette??'palette.0').split('.')[1]));
          this.action(u,equipped,x,top+ch-foot/2-6,cw-18,foot);
        }else{
          const foot=ch<175?26:35;
          const artH=ch-foot-49;
          if(!this.armed||(u.slot!=='flame'&&u.slot!=='shield'))shopArt(this,u,x,top+10+artH/2,cw-18,artH,selectedFighter(look,this.unlocks).index!,Number((look.palette??'palette.0').split('.')[1]),loadSave().name??'',this.effects);
          const epic=u.id==='flame.prismatic';
          if(epic){
            const spectrum=[0x9e72ff,0x50ccff,0x65ffbb,0xffe376,0xff8857,0xff66ca];
            const step=(cw-28)/spectrum.length;
            spectrum.forEach((colour,i)=>g.fillStyle(colour).fillRect(x-cw/2+14+i*step,top+5,step+.2,3));
          }
          if(epic&&!this.armed)this.epicBadge(x-cw/2+10,top+11);
          const title=text(this,x,top+ch-foot-23,u.name,cw<175?13:16,'#e8f0ff').setOrigin(.5);
          title.setScale(Math.min(1,(cw-16)/title.width));
          this.action(u,equipped,x,top+ch-foot/2-8,cw-18,foot);
        }
        this.cards.push({ u, x, y, w: cw, h: ch });
      }
    });
    const firstShip=shipTab&&TUNE.unlockPrices.firstShip<TUNE.unlockPrices.ship&&
      this.cards.some(c=>!this.owned(c.u.id)&&this.priceOf(c.u)===TUNE.unlockPrices.firstShip);
    const hint = firstShip ? 'First fighter '+cr(TUNE.unlockPrices.firstShip)+'  /  Next '+cr(TUNE.unlockPrices.ship)+'  ·  Puffin mines +50%' : shipTab ? 'Puffin  ·  +50% mined minerals  /  90 hull  /  Short-range cutters' : openTab === 1 ? 'Cosmetic only · Select an item to buy or equip' : 'Review your last 10 runs.';
    if (this.note) text(this, w / 2, h - 16, this.note, 12, '#dfe4e9').setOrigin(0.5);
    else if (hint) text(this, w / 2, h - 16, hint, w<650?10:11, '#acbdce').setOrigin(0.5);
    if (this.showRuns) this.drawRuns(w, h);
    this.purchasePanel(w,h);
    versionStamp(this);
  }

  private drawEvolution(w:number,h:number,top=104):void{
    const gap=14,cw=Math.min(410,(w-40-2*gap)/3),ch=Math.min(510,h-top-(h<300?24:50)),y=top+ch/2;
    const equipped=equippedBuilds(this.unlocks,loadSave().disabledEvolutions);
    for(const build of[0,1,2] as const){
      const u=UNLOCKS.find(u=>u.slot==='evolution'&&u.index===build)!,owned=this.owned(u.id),armed=this.armed===u.id;
      const x=w/2+(build-1)*(cw+gap);
      const active=equipped.includes(build);
      const price=owned?null:this.priceOf(u);
      const status=owned?(active?'EQUIPPED  ·  TAP TO REMOVE':'+   EQUIP'):'BUY';
      evolutionCard(this,build,u.name,status,active,x,y,cw,ch,Number((loadSave().look?.palette??'palette.0').split('.')[1]),price,price!==null&&this.credits!==null&&price>this.credits);
      this.builds.push({u,x,y,w:cw,h:ch});
    }
    if(!this.note&&h>=300)text(this,w/2,y+ch/2+28,'Equip any combination. Meet the requirements to draw a gold card.\nEvolution keeps slot levels and replaces fighter weapons with a fixed kit.',w<650?9:11,metal.muted).setOrigin(.5).setAlign('center');
  }

  private drawShipStats(chassis:number,name:string,x:number,y:number,w:number,h:number,palette:number):void{
    // Short, wide cards (phones in landscape): art on the left, stats on the right, so the ship stays big.
    if(h<300&&w>=149){this.drawShipStatsSide(chassis,name,x,y,w,h,palette);return;}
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
  }

  private drawShipStatsSide(chassis:number,name:string,x:number,y:number,w:number,h:number,palette:number):void{
    const left=x-w/2+10,top=y-h/2,g=this.add.graphics(),artW=Math.round((w-20)*(w<230?.37:.42)),artTop=top+23,artH=h-42;
    titleType(text(this,x,top+13,name.toUpperCase(),13,css(metal.light))).setOrigin(.5);
    turntable(g,left,artTop,artW,artH);
    shipPreview(this,chassis,palette,left+artW/2,artTop+artH/2,artW-6,artH-6,{spin:true,relative:true,relativeFloor:.83});
    const sx=left+artW+(w<175?1:8),sw=x+w/2-10-sx,rows=shipStatBars(chassis,TUNE),row=Math.min(20,artH/rows.length),labelW=w<175?32:w<230?36:44,valueW=w<175?23:w<230?28:34,barW=Math.max(8,sw-labelW-valueW),y0=artTop+(artH-row*rows.length)/2;
    rows.forEach((stat,i)=>{
      const sy=y0+i*row+row/2;
      text(this,sx,sy,w<175?stat.label.replace('GUN DPS','DPS'):stat.label,w<175?9:10,'#9fb7c8').setOrigin(0,.5);
      text(this,x+w/2-10,sy,stat.display,w<175?9:10,css(metal.light)).setOrigin(1,.5);
      g.fillStyle(metal.seam,.9).fillRect(sx+labelW,sy-1.5,barW,3);
      g.fillStyle(metal.steel,.85).fillRect(sx+labelW,sy-1.5,barW*stat.fill,3);
    });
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
      play(u.slot==='qol'?'tap':'equip');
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
    if(this.armed!==u.id){
      play('tap');
      this.armed=u.id;
      this.confirmAt=this.time.now+240;
      this.note='';
      this.layout();
      return;
    }
    const premium=!!u.crystalPrice;
    const funds=premium?this.crystals:this.credits;
    if(this.busy||funds===null||funds<price)return;
    const revision=++this.accountRevision;
    this.busy=true;
    this.layout();
    const r = await buyUnlock(u.id,price,premium?'crystals':'credits');
    if(revision!==this.accountRevision||!this.scene.isActive())return;
    this.armed=null;
    if ('error' in r) {
      this.note = r.error;
      const current=await ensureAccount();
      if(revision!==this.accountRevision||!this.scene.isActive())return;
      if(current){this.crystals=current.crystals??0;this.credits=current.balance;this.unlocks=current.unlocks;}
    }
    else {
      play(price>0?'purchase':'equip');
      const remaining=premium?r.crystals:r.balance;
      if(price>0&&remaining!==undefined)this.receipt={premium,from:remaining+price,to:remaining,at:this.time.now};
      if(r.crystals!==undefined)this.crystals=r.crystals;
      this.credits = r.balance;
      this.unlocks = r.unlocks;
      // Wear it straight away (except quality-of-life items, which just work).
      if (u.slot !== 'qol'&&u.slot!=='evolution') writeSave({ look: { ...(loadSave().look ?? {}), [u.slot]: u.id } });
      this.note = u.slot==='evolution'?`${u.name} unlocked · equipped · ✓ Saved`:`${u.name} bought · ✓ Saved`;
    }
    this.busy=false;
    if (this.scene.isActive()) this.layout();
  }

  update(_time:number,delta:number): void {
    this.effects.update(delta);
    if(menuScreenLeaving(this)){intents.drainTaps();return;}
    this.countBalance();
    if(this.busy){intents.drainTaps();intents.consume('pause');return;}
    if (intents.consume('pause')) {
      if(this.armed){this.armed=null;this.layout();return;}
      leaveMenuScreen(this,()=>this.scene.start('menu'));
      return;
    }
    if(this.dialog){const d=this.dialog,dx=d.w/2+11;intents.setFocus([{x:d.x-dx,y:d.y,w:d.w,h:44},d.canBuy?{x:d.x+dx,y:d.y,w:d.w,h:44}:null]);}
    else if(!this.showRuns)intents.setFocus([this.backButton,...this.tabs,...this.subTabs,...this.builds,...this.cards]);
    for (const t of intents.drainTaps()) {
      if(this.dialog){
        const d=this.dialog;
        if(this.time.now<this.confirmAt)return;
        if(Math.abs(t.y-d.y)<=22){
          const dx=d.w/2+11;
          if(Math.abs(t.x-d.x-dx)<=d.w/2&&d.canBuy){
            const item=UNLOCKS.find(u=>u.id===this.armed);
            if(item)void this.tapCard(item);
          }else if(Math.abs(t.x-d.x+dx)<=d.w/2||(!d.canBuy&&Math.abs(t.x-d.x-dx)<=d.w/2)){
            play('tap');
            this.armed=null;this.layout();
          }
        }
        return;
      }
      if (this.showRuns) {
        this.showRuns = false;
        this.layout();
        return;
      }
      const tab = this.tabs.find((b) => Math.abs(t.x - b.x) <= b.w / 2 && Math.abs(t.y - b.y) <= b.h / 2);
      const sub = this.subTabs.find((b) => Math.abs(t.x - b.x) <= b.w / 2 && Math.abs(t.y - b.y) <= b.h / 2);
      if (sub) {
        play('tap');
        openSub[openTab] = sub.index;
        this.armed = null;
        this.note = '';
        this.layout();
        return;
      }
      if (tab) {
        play('tap');
        openTab = tab.index;
        this.armed = null;
        this.note = '';
        this.layout();
        return;
      }
      const b = this.backButton;
      if (Math.abs(t.x - b.x) <= b.w / 2 && Math.abs(t.y - b.y) <= b.h / 2) {
        play('tap');
        leaveMenuScreen(this,()=>this.scene.start('menu'));
        return;
      }
      if(this.busy)continue;
      
      const build=this.builds.find(b=>Math.abs(t.x-b.x)<=b.w/2&&Math.abs(t.y-b.y)<=b.h/2);if(build){void this.tapCard(build.u);return;}
      if (this.busy) continue;
      const c = this.cards.find((c) => Math.abs(t.x - c.x) <= c.w / 2 && Math.abs(t.y - c.y) <= c.h / 2);
      if (c) {void this.tapCard(c.u);return;}
    }
  }
}
