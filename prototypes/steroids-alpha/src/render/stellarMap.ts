import { survivalBest } from '../tutorial/survival';
import Phaser from 'phaser';
import { PLANETS, CLANS } from '../../sim/planets';
import { Station3D, STATION_REACH } from './station3d';
import type { PlanetId } from '../../sim/planets';
import { clientTune } from '../clientTune';
import { text, titleType } from '../scenes/common';
import { PlanetGround } from './planetGround';
import { drawTavernMapMarker } from './tavernMapMarker';
import { metal, metalPanel, UI, css } from './ui';

interface Rect { x: number; y: number; w: number; h: number; }
interface Globe extends Rect { id: PlanetId; radius: number; ground: PlanetGround | null; station: Station3D | null; }
export type MapAction = {kind:'survival'|'inspectSurvival'} | { kind: 'close' } | { kind: 'select' | 'warp'; planet: PlanetId } | { kind: 'joinAs' | 'chooseSide'; clan: number } | { kind: 'notify' };
/** Warzone round state from the server's planet list (owner, 17 November 2026). */
export interface WarStatus { phase: string; left: number }

const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;
/** Warzone state in words for the map. */
export function warLabel(st: WarStatus | null | undefined): { text: string; open: boolean } {
  if (!st) return { text: 'Status unknown', open: true };
  switch (st.phase) {
    case 'countdown': return { text: `Starts in ${st.left}s · join now`, open: true };
    case 'war': case 'release': return { text: `Battle in progress · ${mmss(st.left)}`, open: false };
    case 'over': return { text: 'Round ending', open: false };
    case 'cooldown': return { text: `Opens in ${st.left}s`, open: false };
    default: return { text: 'Open · waiting for both sides', open: true };
  }
}

/** Territory rules are the existing game rules; no generated populations or resource estimates. */
export function planetIntel(id: PlanetId, clan: number): { relation: string; colour: number; resources: string; note: string } {
  const p = PLANETS.find(p => p.id === id)!;
  if (p.id === 'arena') return { relation: 'TEAM DEATHMATCH', colour: 0xc9a0ff, resources: 'Minerals level you up · nothing banks',
    note: '5v5: Crimson vs Azure. Pick a side in the lobby; most kills when the timer ends wins.' };
  if (p.id === 'tavern') return { relation: 'SOCIAL STATION', colour: 0xffc46b, resources: 'No combat · no mining',
    note: 'Weapons are offline here. Meet other pilots, chat and take a break between runs.' };
  if (p.id === 'warzone') return { relation: 'CLAN WAR', colour: 0xff9a6a, resources: 'Temporary minerals · no banked rewards',
    note: 'Crimson attacks; Azure defends the Nexus. Destroy towers and shields to reach the Nexus. The map locks during battle.' };
  if (p.clan) {
    const own = p.clan === clan;
    return { relation: own ? 'FRIENDLY HOME' : 'ENEMY TERRITORY', colour: own ? 0x8bd9ba : UI.uiDanger,
      resources: own?'Minerals + fuel':'No mining for visitors',
      note: own ? 'Collect fuel, then dock at a Nexus pad to unload it.' : `${CLANS.find(c => c.id === p.clan)?.name} defence towers. Visitors cannot mine.` };
  }
  return { relation: p.bots ? 'DRONES + PVP' : 'OPEN PVP', colour: p.bots ? UI.uiDanger : metal.steel,
    resources: 'Minerals · bank on warp out',
    note: p.bots ? 'Enemy drones and rival pilots can attack you.' : 'No defence towers or drones. Other pilots can still attack you.' };
}

/** Five bounded uses of the actual terrain shader; shared textures, no per-frame canvas uploads. */
export class StellarMap {
  readonly mystery:Rect;
  readonly planets: Globe[] = [];
  readonly closeButton: Rect;
  private orbit: Phaser.GameObjects.Graphics;
  private selection: Phaser.GameObjects.Graphics;
  private meta!:Phaser.GameObjects.Text;
  private detailTop=0;
  private short=false;
  private infoButton!:Rect;
  infoOpen=false;
  private infoClose:Rect|null=null;
  private infoObjects:Phaser.GameObjects.GameObject[]=[];
  private detail: Phaser.GameObjects.Text;
  private resource: Phaser.GameObjects.Text;
  private note: Phaser.GameObjects.Text;
  private prompt: Phaser.GameObjects.Text;
  private populations = new Map<PlanetId, Phaser.GameObjects.Text>();
  private bounds: Rect;

  constructor(private scene: Phaser.Scene, w: number, h: number, private clan: number,
    public selected: PlanetId | 'survival' | null, private counts: Record<string, number> | null, private war: WarStatus | null = null, public notify = false) {
    const width = Math.min(960, w - 24), height = Math.min(610, h - 24);
    const left = (w - width) / 2, top = (h - height) / 2;
    const compact=height<420,narrow=width<560&&!compact;
    const short=this.short=height<340,detailHeight=narrow?160:short?104:136;
    this.bounds = { x: w / 2, y: h / 2, w: width, h: height };
    const g = scene.add.graphics().setDepth(200);
    g.fillStyle(0x080b10, .88); g.fillRect(0, 0, w, h);
    metalPanel(g, left, top, width, height, 'standard');
    const chartH=height-53-detailHeight;
    g.fillStyle(0x0c1015,1).fillRect(left+8,top+53,width-16,chartH);
    for(let i=0;i<=24;i++){
      const x=left+16+(width-32)*i/24;
      g.lineStyle(1,metal.steel,.34).lineBetween(x,top+53,x,top+53+(i%4?3:7));
      if(i%4===0)g.lineStyle(1,metal.steel,.065).lineBetween(x,top+60,x,top+53+chartH);
    }
    g.lineStyle(1,metal.steel,.5).lineBetween(left+8,top+53+chartH,left+width-8,top+53+chartH);
    // A chart, rather than a physically scaled solar system: destinations remain easy to tap.
    for (let i = 0; i < 48; i++) {
      const x = left + 18 + ((i * 113.7) % (width - 36));
      const y = top + 54 + ((i * 47.3) % Math.max(1, height - 174));
      g.fillStyle(metal.steel, i % 3 ? .18 : .45); g.fillRect(x, y, i % 5 ? 1 : 2, 1);
    }
    titleType(text(scene, left + 20, top + 15, 'WARP MAP', 19, css(metal.light))).setDepth(204);
    this.closeButton = { x: left + width - 31, y: top + 28, w: 44, h: 40 };
    metalPanel(g, this.closeButton.x - 22, top + 8, 44, 40,'recess');
    text(scene, this.closeButton.x, top + 27, '×', 24).setOrigin(.5).setDepth(204);
    this.orbit = scene.add.graphics().setDepth(201);
    this.selection = scene.add.graphics().setDepth(203);
    const bodyTop = top + 56, bodyHeight = height - 56 - detailHeight;
    const radius=Math.max(14,Math.min(compact?34:48,bodyHeight/(narrow?10:3.2),width/20));
    this.orbit.lineStyle(1, metal.steel, .13);
    this.orbit.strokeEllipse(w / 2, bodyTop + bodyHeight * .48, width * .85, bodyHeight * .55);
    PLANETS.forEach((p, i) => {
      const x=narrow?left+width*(i%2?.73:.27):left+width*(i+.5)/8;
      const y=narrow?bodyTop+bodyHeight*(.085+.242*Math.floor(i/2)):bodyTop+bodyHeight*(compact?.37:[.48,.29,.56,.36,.5,.3,.52][i]);
      const tint: [number, number, number] = p.id === 'arena' ? [1.15, .8, 1.45] : p.id === 'warzone' ? [1.4, .78, .5] : p.clan === 1 ? [1.35, .72, .74] : p.clan === 2 ? [.55, .82, 1.55] : p.id === 'alpha' ? [.8, .95, 1.08] : [1, .84, 1];
      // The Tavern uses a floating model or a flat station marker.
      const tavern = p.id === 'tavern';
      const station = tavern ? Station3D.create(scene, 203) : null;
      const ground = tavern ? null : new PlanetGround(scene, 202, tint, p.id === 'warzone' ? 'warzone' : undefined);
      const globe = { id: p.id, x, y, w: radius * 2 + 22, h: radius * 2 + 42, radius, ground, station };
      this.planets.push(globe);
      text(scene, x, y + radius + 14, (width<560&&!narrow&&p.clan&&p.id!=='warzone'?CLANS.find(c=>c.id===p.clan)!.name:p.id==='tavern'&&width<760?'Tavern':p.label).toUpperCase(), short?11:compact?12:14, css(UI.uiText)).setOrigin(.5, 0).setDepth(204);
      this.populations.set(p.id, text(scene, x, y + radius + (compact?26:30), '', 10, '#a5bdcf').setOrigin(.5, 0).setDepth(204).setVisible(bodyHeight>128));
    });
    // Solo runs never enter PLANETS or multiplayer matchmaking.
    const mx=left+width*(narrow?.73:7.5/8),my=bodyTop+bodyHeight*(narrow?.811:compact?.37:.32);
    this.mystery={x:mx,y:my,w:narrow?width*.43:width/8,h:radius*2+32};
    const orb=scene.add.graphics().setDepth(202);
    orb.fillStyle(0x483679).fillCircle(mx,my,radius);
    orb.fillStyle(0x17142e).fillCircle(mx+radius*.09,my+radius*.05,radius*.94);
    orb.lineStyle(1.5,0xb18ffe,.9).strokeCircle(mx,my,radius);
    orb.lineStyle(1,0x9172ff,.6).strokeEllipse(mx,my,2.5*radius,radius*.55);
    titleType(text(scene,mx,my,'?',Math.round(radius*1.42),'#f9efff')).setOrigin(.5).setDepth(204);
    text(scene,mx,my+radius+14,'SURVIVAL',short?11:compact?12:14,'#d6baff').setOrigin(.5,0).setDepth(204);
    const dy=this.detailTop=top+height-detailHeight;
    g.lineStyle(1,metal.steel,.4).lineBetween(left+8,dy,left+width-8,dy);
    this.detail=text(scene,left+16,dy+(short?6:8),'',short?16:compact?18:20).setWordWrapWidth(width-100).setDepth(204);
    this.meta=text(scene,left+16,dy+(short?26:32),'',short?10:11,'#a5bdcf').setDepth(204);
    this.resource=text(scene,left+16,dy+(short?40:51),'',short?10:11,css(metal.light)).setWordWrapWidth(width-32).setDepth(204);
    this.note=text(scene,left+16,dy+68,'',11,'#9fb5c7').setWordWrapWidth(width-32).setDepth(204).setVisible(!short);
    this.prompt=text(scene,left+16,top+height-15,'',11,metal.muted).setOrigin(0,1).setDepth(204);
    this.infoButton={x:left+width-42,y:dy+22,w:52,h:40};metalPanel(g,this.infoButton.x-26,dy+2,52,40,'recess');text(scene,this.infoButton.x,dy+22,'Info',11).setOrigin(.5).setDepth(204);
    this.showDetails(); this.setCounts(counts); this.update(0);
  }

  /** Warzone buttons under the details: side selection/join (no clan yet) or auto-join (closed). */
  private buttons: { action: MapAction; x: number; y: number; w: number; h: number }[] = [];
  private buttonGfx: Phaser.GameObjects.Graphics | null = null;
  private buttonTexts: Phaser.GameObjects.Text[] = [];

  setCounts(counts: Record<string, number> | null, war: WarStatus | null = this.war): void {
    this.war = war;
    this.counts = counts;
    for (const [id, t] of this.populations) t.setText(this.population(id));
    this.showDetails();
  }

  private population(id: PlanetId): string {
    const n = this.counts?.[id];
    const players = n === undefined || n < 0 ? '—' : `${n} ${n === 1 ? 'player' : 'players'}`;
    return id === 'warzone' && !this.short ? `${players}\n${warLabel(this.war).text.split(' · ')[0]}` : players;
  }

  private drawButtons():void{
    this.buttonGfx?.destroy();this.buttonTexts.forEach(t=>t.destroy());this.buttonTexts=[];this.buttons=[];
    if(!this.selected)return;
    const b=this.bounds,y=b.y+b.h/2-30,g=this.buttonGfx=this.scene.add.graphics().setDepth(205),open=warLabel(this.war).open;
    const add=(label:string,x:number,w:number,action:MapAction,primary=false,colour=metal.light)=>{
      metalPanel(g,x-w/2,y-22,w,44,primary?'primary':'standard');
      this.buttonTexts.push(text(this.scene,x,y,label,primary?16:13,css(colour)).setOrigin(.5).setDepth(206));
      this.buttons.push({action,x,y,w,h:44});
    };
    if(this.selected==='survival'){
      const width=Math.min(170,b.w-32);
      add('START RUN',b.x+b.w/2-16-width/2,width,{kind:'survival'},true);
    }else if(this.selected!=='warzone'||(this.clan&&open)){
      const width=Math.min(164,b.w*.34);
      add('WARP IN',b.x+b.w/2-16-width/2,width,{kind:'warp',planet:this.selected},true);
    }else if(!this.clan){
      const bw=Math.min(170,(b.w-48)/2);
      add('CRIMSON · ATTACK',b.x-bw/2-5,bw,{kind:open?'joinAs':'chooseSide',clan:1},false,CLANS[0].colour);
      add('AZURE · DEFEND',b.x+bw/2+5,bw,{kind:open?'joinAs':'chooseSide',clan:2},false,CLANS[1].colour);
    }else add(this.notify?'CANCEL AUTO-JOIN':'AUTO-JOIN WHEN OPEN',b.x,Math.min(240,b.w-32),{kind:'notify'},this.notify);
  }
  private showDetails():void{
    if(!this.selected){this.detail.setText('Select a destination');this.meta.setText('');this.resource.setText('');this.note.setText('');this.prompt.setText('');this.drawButtons();return;}
    if(this.selected==='survival'){
      this.detail.setText('Survival').setColor('#e1ccff');
      this.meta.setText('SOLO  ·  20:00  ·  BEST '+survivalBest().toLocaleString()).setColor('#c3adff');
      this.resource.setText('Random world · No warp or rewards');
      this.note.setText('Aim to fire. Collect minerals to upgrade.');
      this.prompt.setText('');this.drawButtons();if(this.infoOpen)this.drawInfo();return;
    }
    const p=PLANETS.find(p=>p.id===this.selected)!,intel=planetIntel(p.id,this.clan),war=p.id==='warzone'?warLabel(this.war):null;
    this.detail.setText(p.label).setColor(css(UI.uiText));this.meta.setText(`${intel.relation} · ${this.population(p.id).split('\n')[0]}`).setColor(css(intel.colour));if(this.short&&war)this.meta.setText(`${war.open?'OPEN':'CLOSED'} · ${this.population(p.id).split('\n')[0]}`);this.resource.setText(intel.resources);
    this.note.setText(war?war.text:'');
    this.prompt.setText('');
    this.drawButtons();if(this.infoOpen)this.drawInfo();
  }
  private drawInfo():void{
    this.infoObjects.forEach(o=>o.destroy());this.infoObjects=[];
    const b=this.bounds,left=b.x-b.w/2+12,top=b.y-b.h/2+54,w=b.w-24,h=b.h-66,g=this.scene.add.graphics().setDepth(208);
    metalPanel(g,left,top,w,h,'standard');this.infoObjects.push(g);
    const add=(x:number,y:number,s:string,size=12)=>{const t=text(this.scene,x,y,s,size,'#dfe8ff').setDepth(209);this.infoObjects.push(t);return t;};
    add(left+16,top+14,this.selected==='survival'?'Survival':this.selected?PLANETS.find(p=>p.id===this.selected)!.label:'Planet map',18);
    const message=this.selected==='survival'?'Survive 20 waves. Aim to fire and collect minerals to pick upgrades. Destroy Primes for repairs. All three worlds play alike. Scores stay on this device.':this.selected?planetIntel(this.selected,this.clan).note:'Choose a planet to inspect its danger, players and resources. Tap it again to warp in.';
    const rules=add(left+16,top+48,message,this.short?10:12).setWordWrapWidth(w-32);
    if(this.selected==='warzone'&&!this.short)add(left+16,top+56+rules.height,'No banked rewards. Auto-join waits here until it opens.',11).setWordWrapWidth(w-32);
    this.infoClose={x:left+w/2,y:top+h-28,w:Math.min(180,w-32),h:44};metalPanel(g,this.infoClose.x-this.infoClose.w/2,this.infoClose.y-22,this.infoClose.w,44);add(this.infoClose.x,this.infoClose.y,'Back to map',12).setOrigin(.5);
  }
  /** What a gamepad cursor snaps between (padFocus.ts): the open info card's button, else the map's controls and planets. */
  focusTargets():Rect[]{
    if(this.infoOpen)return this.infoClose?[this.infoClose]:[];
    return [this.closeButton,this.infoButton,this.mystery,...this.buttons,...this.planets.map(p=>({x:p.x,y:p.y,w:p.w,h:p.radius*2}))];
  }
  tap(x:number,y:number):MapAction|null{
    const hit=(r:Rect)=>Math.abs(x-r.x)<=r.w/2&&Math.abs(y-r.y)<=r.h/2;
    if(hit(this.closeButton)||!hit(this.bounds))return{kind:'close'};
    if(this.infoOpen){if(this.infoClose&&hit(this.infoClose))this.dismissInfo();return null;}
    if(hit(this.infoButton)){this.infoOpen=true;this.drawInfo();return null;}
    const button=this.buttons.find(hit);if(button)return button.action;
    if(hit({...this.mystery,y:this.mystery.y+10})){
      if(this.selected==='survival')return {kind:'survival'};
      this.selected='survival';this.showDetails();return {kind:'inspectSurvival'};
    }
    const p=this.planets.find(p=>Math.abs(x-p.x)<=p.w/2&&y>=p.y-p.radius-8&&y<=p.y+p.radius+40);if(!p)return null;
    if(this.selected===p.id){if(p.id==='warzone'&&(!warLabel(this.war).open||!this.clan))return null;return{kind:'warp',planet:p.id};}
    this.selected=p.id;this.showDetails();return{kind:'select',planet:p.id};
  }
  dismissInfo():boolean{if(!this.infoOpen)return false;this.infoOpen=false;this.infoObjects.forEach(o=>o.destroy());this.infoObjects=[];this.infoClose=null;return true;}

  update(time: number): void {
    this.selection.clear();
    const {x,y,h}=this.mystery;
    const r=(h-32)*.5+6;
    this.selection.lineStyle(this.selected==='survival'?3:1,0xc5a2ff,.7+.25*Math.sin(time*.004));
    if(this.selected==='survival')this.selection.strokeCircle(x,y,r);
    for(const a of [0,Math.PI])this.selection.beginPath().arc(x,y,r+3,a+time*.0008,a+time*.0008+.88).strokePath();
    this.planets.forEach((p, i) => {
      const size = Math.ceil(p.radius * 2.3), turn = time * .07 + i * 710;
      if (p.station) {
        // Static and floating: a fixed three-quarter view with a slow bob.
        p.station.draw({ at: { x: p.x, y: p.y + Math.sin(time / 900) * p.radius * .06, scale: p.radius * 1.32 / STATION_REACH, visible: true }, spin: .5, tilt: .72, sun: { x: -.6, y: -.35, z: .72 }, daylight: .9, brightness: 1 });
      } else if (p.id === 'tavern') {
        drawTavernMapMarker(this.selection, p.x, p.y, p.radius);
      }
      p.ground?.update(size, size, p.radius / clientTune.render.planetRadius, {
        camera: { x: turn, y: i * 260 }, sun: { x: -.6, y: -.35, z: .72 }, daylight: .9, brightness: .9,
      });
      p.ground?.setPosition(p.x - size / 2, p.y - size / 2);
      // Canvas compatibility: projected surface marks rotate over the shared disc as well.
      if (this.scene.game.renderer.type !== Phaser.WEBGL && p.ground) {
        for (let j = 0; j < 14; j++) {
          const lon = j * 2.4 + time * .00024 + i, lat = Math.asin((j + .5) / 7 - 1);
          const z = Math.cos(lon) * Math.cos(lat); if (z <= .05) continue;
          const x = p.x + Math.sin(lon) * Math.cos(lat) * p.radius, y = p.y + Math.sin(lat) * p.radius;
          this.selection.lineStyle(1, 0xd7c4b0, .24 * z);
          this.selection.strokeEllipse(x, y, p.radius * .28 * z, p.radius * .2);
        }
        const shade: { x: number; y: number }[] = [];
        for (let j = 0; j <= 24; j++) { const a = -Math.PI / 2 + j * Math.PI / 24; shade.push({ x: p.x + Math.cos(a) * p.radius, y: p.y + Math.sin(a) * p.radius }); }
        for (let j = 24; j >= 0; j--) { const a = -Math.PI / 2 + j * Math.PI / 24; shade.push({ x: p.x + Math.cos(a) * p.radius * .22, y: p.y + Math.sin(a) * p.radius }); }
        this.selection.fillStyle(0x020710, .48); this.selection.fillPoints(shade, true);
      }
      if (p.id === this.selected) {
        this.selection.lineStyle(2, 0x91e5ff, .8 + Math.sin(time / 250) * .14);
        this.selection.strokeCircle(p.x, p.y, p.radius + 7);
        for(let j=0;j<4;j++){
          const a=j*Math.PI/2+time*.00028;
          this.selection.lineStyle(2,0xdbeef4,.8).beginPath().arc(p.x,p.y,p.radius+11,a,a+.34).strokePath();
        }
      }
    });
  }

  destroy(): void {this.infoObjects.forEach(o=>o.destroy());this.infoObjects=[]; for (const p of this.planets) { p.ground?.destroy(); p.station?.destroy(); } this.buttonGfx?.destroy(); this.buttonTexts.forEach((t) => t.destroy()); }
}
