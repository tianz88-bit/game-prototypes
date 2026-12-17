import { leaveMenuScreen, menuScreenLeaving, revealMenuScreen } from '../render/menuTransition';
import { selectedFighter } from '../../sim/unlocks';
import { chassisStats } from '../../sim/chassis';
import { TUNE } from '../../sim/tune';
import { combatKey } from '../render/combatSprites';
import { shipPreview, previewSpinAngle } from '../render/shipPreview';
import { rigAngle } from '../render/shipRig';
import { menuLight } from '../render/menuLight';
import { PALETTES } from '../render/palette';
// Main menu: name, clan, loadout and a two-step destination choice through the Warp stellar map.
import Phaser from 'phaser';
import { CLANS, PLANETS } from '../../sim/planets';
import type { PlanetId } from '../../sim/planets';
import { SHARE_URL, logicalSize, serverOrigin } from '../base';
import QRCode from 'qrcode';
import { goImmersive } from '../input/immersive';
import { intents } from '../input/intents';
import { fitCamera, text, titleType, versionStamp } from './common';
import { cleanName } from '../../sim/protocol';
import { loadSave, writeSave } from '../save';
import { clientTune } from '../clientTune';
import { css, metal, metalPanel } from '../render/ui';
import { ensureAccount, recoverAccount } from '../net/account';
import {landingLayout,menuDialog} from '../render/landingLayout';
import type { MenuRect } from '../render/landingLayout';
import { actionBadge, actionTint, drawMenuStage, menuButtonFace, menuTabs, menuHangar, menuIce, menuPressFace, utilityIcon, warpFace } from '../render/menuArt';
import { StellarMap, warLabel } from '../render/stellarMap';
import { wallet } from '../render/credits';
import { rocks3dAvailable } from '../render/rocks3d';
import { HangarCrane3D, hangarCraneAvailable } from '../render/hangarCrane3d';
import { changeChannel, channelState, type Channel, isMuted, play, setMuted } from '../audio/sfx';
import type { WarStatus } from '../render/stellarMap';

export interface MenuButton {
  id: PlanetId;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Phones only open their keyboard when the player taps a real text field themselves (a field focused
 * from script does not count on iOS, and a touch's pointerdown is not a user gesture). So the name box
 * is drawn on the canvas and one see-through input element sits exactly on top of it: the tap lands on
 * the field and the browser opens the keyboard. Nothing else on the page is DOM.
 */
let field: HTMLInputElement | null = null;
function nameField(): HTMLInputElement {
  if (!field) {
    field = document.createElement('input');
    field.type = 'text';
    field.maxLength = 16;
    field.autocomplete = 'off';
    field.spellcheck = false;
    field.setAttribute('aria-label', 'Pilot name');
    field.enterKeyHint = 'done';
    // 16px stops iOS zooming in. The canvas draws the text and caret, so the field shows nothing itself.
    field.style.cssText =
      'position:fixed;display:none;margin:0;padding:0;border:0;outline:none;background:transparent;' +
      'color:transparent;caret-color:transparent;font-size:16px;z-index:5;touch-action:manipulation;';
    // Inside the game's container, so it turns with the game when drawn sideways (base.placeContainer);
    // the container's transform makes this fixed field position in the game's logical space.
    (document.getElementById('app') ?? document.body).appendChild(field);
  }
  return field;
}

/** What's new (owner, 6 December 2026): one short card per update; bump NEWS_ID to show it again. */
const NEWS_ID = '2026-12-08';
const NEWS: [string, string][] = [
  ['LESSONS', 'Learn to fly is now five short lessons. Replay any one from the list.'],
  ['HITS', 'Shots count where you saw the enemy. Every hit flashes and bursts, with new sounds.'],
  ['AIMING', 'White diamond: where to aim at the enemy ahead. Red edge arrows: enemies just off screen.'],
  ['LAWLESS', 'Bots sharpen as the top pilot levels up. Evolve, and three of them hunt you together.'],
  ['HANGAR', `Ships, Style and Extras. Your first additional fighter costs ${TUNE.unlockPrices.firstShip.toLocaleString('en-US')} credits.`],
  ['ARENA', '5v5 team deathmatch on the Warp map. Most kills in 5:00 wins. Nothing banks.'],
];

export class MenuScene extends Phaser.Scene {
  buttons: MenuButton[] = [];
  nameBox = { x: 0, y: 0, w: 0, h: 0 };
  clanButtons: { id: number; x: number; y: number; w: number; h: number }[] = [];
  /** PC controls setting (owner, 16 November 2026): mouse marker (default) or keyboard steering. */
  controlButtons: { id: 'marker' | 'craft'; x: number; y: number; w: number; h: number }[] = [];
  /** KEY HINTS on/off (PC only). */
  hintButtons: { on: boolean; x: number; y: number; w: number; h: number }[] = [];
  /** Objective tags in flight on or off (owner, 17 December 2026). */
  objectiveButtons: { on: boolean; x: number; y: number; w: number; h: number }[] = [];
  soundButtons: { channel: Channel | "master"; action: -1 | 0 | 1; x: number; y: number; w: number; h: number }[] = [];
  fireModeButtons: { mode: 'hold' | 'toggle' | 'auto'; x: number; y: number; w: number; h: number }[] = [];
  private nameText!: Phaser.GameObjects.Text;
  private nameFrame!: Phaser.GameObjects.Rectangle;
  warpButton: { x: number; y: number; w: number; h: number } | null = null;
  stellarMap: StellarMap | null = null;
  private mapOpen = false;
  private selectedPlanet: PlanetId | null = null;
  /** Tutorial planet (owner, 16 November 2026): single player, from the menu only. */
  private tutorialButton: { x: number; y: number; w: number; h: number } | null = null;
  utility:'settings'|'account'|'share'|'news'|null=null;
  utilityButtons:{id:string;x:number;y:number;w:number;h:number}[]=[];
  panelClose:{x:number;y:number;w:number;h:number}|null=null;
  restoreButton:{x:number;y:number;w:number;h:number}|null=null;
  settingsTabs:{id:'clan'|'controls'|'sound';x:number;y:number;w:number;h:number}[]=[];
  private retry3D:MenuRect|null=null;
  settingsTab:'clan'|'controls'|'sound'='clan';
  heroPreview:Phaser.GameObjects.Container|null=null;
  /** Shared hangar animation for the GPU and compatibility renderers. */
  crane:HangarCrane3D|null=null;
  private warpPulse!: Phaser.GameObjects.Graphics;
  private updateHangar: (time:number)=>void = ()=>{};
  private updateLight: (time:number)=>void = ()=>{};
  private pressGraphic!: Phaser.GameObjects.Graphics;
  private landingPress: { button: MenuRect; started: number; action: () => void } | null = null;
  shareBox:{x:number;y:number;size:number}|null=null;
  private shareHint!:Phaser.GameObjects.Text;
  private shareHintUntil=0;

  constructor() {
    super('menu');
  }

  create(): void {
    // What's new (owner, 6 December 2026): shown once per update, over the menu; any tap outside closes it.
    this.utility=loadSave().newsSeen===NEWS_ID?null:'news';this.codeMode=false;
    if(this.utility==='news')writeSave({newsSeen:NEWS_ID});
    this.mapOpen = false;
    this.selectedPlanet = null;
    this.landingPress = null;
    this.layout();
    revealMenuScreen(this);
    this.game.events.on('dpr', this.layout, this);
    this.game.events.on('inputdevice', this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off('dpr', this.layout, this);
      this.game.events.off('inputdevice', this.layout, this);
      const f = nameField();
      f.blur();
      f.style.display = 'none';
      intents.textBox = null;
      intents.copyZone = null;
      this.stellarMap?.destroy();
      this.stellarMap = null;
      this.crane?.destroy();
      this.crane = null;
    });
    nameField().onkeydown = (e) => {
      if (e.key !== 'Enter') return;
      if (this.codeMode) void this.submitCode();
      nameField().blur();
    };
    intents.drainTaps();
    void this.refreshAccount();
  }

  /** Bank balance (null until known, or when the bank is unreachable) and the account panel state. */
  credits: number | null = null;
  unlocks: string[] = [];
  private codeMode = false;
  private accountNote = '';
  private recoveryPending=false;
  private async refreshAccount(): Promise<void> {
    const a = await ensureAccount();
    this.credits = a?.balance ?? null;
    this.unlocks = a?.unlocks ?? [];
    if (this.scene.isActive()) this.layout();
  }

  /** Restore: the name box takes a recovery code instead; Enter (or RESTORE again) submits. */
  private async submitCode(): Promise<void> {
    if(this.recoveryPending)return;this.recoveryPending=true;
    const code = nameField().value;
    this.accountNote = 'Checking code…';
    this.layout();
    const r = await recoverAccount(code);
    if ('error' in r) this.accountNote = r.error;
    else {
      this.credits = r.balance;
      this.unlocks = r.unlocks;
      this.accountNote = 'Account restored';
      this.codeMode = false;
      nameField().value = loadSave().name ?? '';
    }
    this.recoveryPending=false;
    if (this.scene.isActive()) this.layout();
  }

  accountButton: { x: number; y: number; w: number; h: number } | null = null;
  evolutionButton: { x: number; y: number; w: number; h: number } | null = null;
  hangarButton: { x: number; y: number; w: number; h: number } | null = null;
  private drawName(x:number,y:number,w:number,label:string,depth=0,height=40):void{
    const f=nameField();this.nameBox={x,y,w,h:height};
    const inline=label==='CALLSIGN';
    if(!inline)text(this,x-w/2+3,y-36,label,11,'#bbc1c7').setDepth(depth);
    this.nameFrame=this.add.rectangle(x,y,w,height,metal.well,1).setStrokeStyle(1,metal.seam).setDepth(depth);
    if(inline){
      const rail=this.add.graphics(),left=x-w/2;
      utilityIcon(rail,'account',left+18,y);
      rail.lineStyle(1,0x515965).lineBetween(left+34,y-10,left+34,y+10);
      rail.lineStyle(3,0xabb5bd).lineBetween(left+w-22,y+4,left+w-13,y-5);
      rail.fillStyle(0xc4ccd0).fillTriangle(left+w-25,y+7,left+w-24,y+3,left+w-21,y+6);
    }
    this.nameText=text(this,x-w/2+(inline?46:10),y,'',inline?Math.round(17*height/40):16).setOrigin(0,.5).setDepth(depth+1);
    if(document.activeElement!==f&&!this.codeMode)f.value=loadSave().name??'';
    f.maxLength=this.codeMode?64:16;f.setAttribute('aria-label',this.codeMode?'Recovery code':'Pilot name');
    Object.assign(f.style,{display:'block',left:`${x-w/2}px`,top:`${y-height/2}px`,width:`${w}px`,height:`${height}px`});
    intents.textBox={zone:{x,y,hw:w/2,hh:height/2},field:f};
  }

  private layout():void{
    // Zero-size frame at boot: lay out on the next real resize (the 'dpr' event) instead.
    {const {w,h}=logicalSize();if(w<16||h<16)return;}
    this.stellarMap?.destroy();this.stellarMap=null;this.crane?.destroy();this.crane=null;
    this.children.getAll().forEach(child=>child.destroy());fitCamera(this);
    const {w,h}=logicalSize(),l=landingLayout(w,h,intents.touch),g=this.add.graphics();
    this.buttons=[];this.clanButtons=[];this.controlButtons=[];this.hintButtons=[];this.objectiveButtons=[];this.soundButtons=[];this.fireModeButtons=[];this.settingsTabs=[];this.retry3D=null;this.panelClose=null;this.restoreButton=null;this.shareBox=null;this.accountButton=null;this.hangarButton=null;this.evolutionButton=null;this.heroPreview=null;
    intents.copyZone=null;intents.textBox=null;
    if(document.activeElement!==nameField()||this.mapOpen||this.utility==='settings'||this.utility==='share'||this.utility==='news')nameField().style.display='none';

    const hero=l.hero,footer=Math.min(...l.utilities.map(item=>item.y-item.h/2))-5;
    const formTop=l.name?l.name.y-41*l.scale:l.warp.y-l.warp.h/2-9;
    this.updateHangar=menuHangar(this,w,h,hero);
    this.updateHangar(this.time.now);
    drawMenuStage(g,l.warp,formTop,footer,w,h,l.scale);
    if(this.textures.exists(combatKey('title-portals'))){
      this.add.image(l.logo.x,l.logo.y,combatKey('title-portals')).setDisplaySize(l.logo.w,l.logo.h);
    }else{
      text(this,l.logo.x-l.logo.w/2,l.logo.y,'STEROIDS–α',Math.min(30,w/13),css(metal.light)).setOrigin(0,.5);
    }
    wallet(this,l.creditX,l.creditY-3,this.credits,l.desktop,false,l.scale);
    const look=loadSave().look??{},ship=selectedFighter(look,this.unlocks),palette=Number((look.palette??'palette.0').split('.')[1]);
    const chassis=ship.index!;
    const fighterSize=hero.h*Math.min(1,chassisStats(chassis,TUNE).radius/TUNE.ship.radius);
    this.heroPreview=shipPreview(this,chassis,palette,hero.x,hero.y,fighterSize,fighterSize,{spin:true});
    this.updateLight=menuLight(this,w,h,hero,chassis,palette,fighterSize,true);
    const padW=Math.min(hero.w*.84,hero.h*1.32);
    this.crane=new HangarCrane3D(this,hero,padW,hero.h*1.13,Math.max(25,Math.min(56,w*.059)));
    const plateW=l.desktop?218*l.scale:Math.min(158,hero.w-8);
    if(!l.compact){
      metalPanel(g,hero.x-plateW/2,l.shipY-(l.desktop?16*l.scale:11),plateW,l.desktop?52*l.scale:39,'recess');
      for(const sign of [-1,1])for(let j=0;j<3;j++){
        const x=hero.x+sign*(plateW/2-14-j*4);
        g.lineStyle(2,metal.steel,.52).lineBetween(x,l.shipY+2,x+sign*3,l.shipY-3);
      }
    }
    titleType(text(this,hero.x,l.shipY,ship.name.toUpperCase(),l.desktop?Math.round(20*l.scale):l.compact?12:14,css(metal.light))).setOrigin(.5).setLetterSpacing(l.desktop?1.2:.5);
    if(!l.compact)text(this,hero.x,l.paletteY,PALETTES[palette]?.name.split(' / ')[0]??'Cobalt',l.desktop?Math.round(14*l.scale):12,'#b5ccdc').setOrigin(.5).setStroke('#080e16',3);
    this.hangarButton=l.hangar;
    this.drawLandingButton(g,l.hangar,'hangar','Hangar',l.desktop?Math.round(15*l.scale):12);

    this.nameBox={x:-1000,y:-1000,w:0,h:0};
    this.nameFrame=this.add.rectangle(-1000,-1000,1,1,0,0);
    this.nameText=text(this,-1000,-1000,'',16).setVisible(false);
    if(l.name)this.drawName(l.name.x,l.name.y,l.name.w,'CALLSIGN',0,l.name.h);
    this.warpButton=l.warp;
    warpFace(g,l.warp);
    this.warpPulse=this.add.graphics();
    const warpX=l.warp.x-l.warp.w/2+16*l.scale;
    titleType(text(this,warpX,l.warp.y,'WARP',Math.min(l.desktop?Math.round(42*l.scale):30,l.warp.w*.16),'#111a22')).setOrigin(0,.5).setLetterSpacing(1);
    this.tutorialButton=l.tutorial;
    const lesson=this.tutorialButton;
    this.drawLandingButton(g,lesson,'learn','Learn to fly',l.desktop?Math.round(14*l.scale):12);
    this.utilityButtons=l.utilities;
    for(const b of l.utilities){

      const label=b.id[0].toUpperCase()+b.id.slice(1);
      this.drawLandingButton(g,b,b.id,label,l.desktop?Math.round(13*l.scale):11,true);
      if(b.id==='account')this.accountButton=b;
    }
    this.pressGraphic=this.add.graphics().setDepth(1);
    if (!this.utility && !this.mapOpen) {
      const stamp = versionStamp(this).setOrigin(0,1).setPosition(9,h-4).setAlpha(.88).setColor('#b1c5d4');
      stamp.setFontSize(l.desktop ? 13 : 10);
      if (l.utilities[0].x-l.utilities[0].w/2 < stamp.width+14) stamp.setY(footer);
    }
    this.showCounts();
    if(this.utility)this.drawUtility(w,h);
    if(this.mapOpen){nameField().blur();nameField().style.display='none';intents.textBox=null;intents.copyZone=null;this.stellarMap=new StellarMap(this,w,h,loadSave().clan??0,this.selectedPlanet,this.counts,this.war,this.notifyWar);this.buttons=this.stellarMap.planets.map(({id,x,y,w,h})=>({id,x,y,w,h}));}
  }

  private drawLandingButton(g: Phaser.GameObjects.Graphics, b: MenuRect, icon: string, label: string, size: number, utility = false): void {
    menuButtonFace(g,b,utility?'utility':'secondary');
    const title=text(this,b.x,b.y,utility?label:label.toUpperCase(),size+(utility?2:3),'#f2f3f4').setFontStyle(utility?'normal':'bold').setOrigin(.5);
    if(!utility&&b.w>=104){
      const inset=actionBadge(g,b,icon);
      title.setX(b.x+inset/2).setScale(Math.min(1,(b.w-inset-12)/title.width));
    }else if(title.width+36<=b.w){
      title.setX(b.x+11);
      utilityIcon(g,icon,b.x-title.width/2-6,b.y);
    }
  }

  private activateLanding(button: MenuRect, action: () => void): void {
    play('tap');
    this.landingPress={button,started:this.time.now,action};
    menuPressFace(this.pressGraphic,button,0);
  }

  private drawUtility(w:number,h:number):void{
    const b=menuDialog(w,h);if(this.utility==='settings')b.h=Math.min(b.h,this.settingsTab==='sound'?260:this.settingsTab==='controls'?(intents.touch?268:282):208);const left=b.x-b.w/2,top=b.y-b.h/2,g=this.add.graphics().setDepth(100);
    if(this.utility!=='account'){nameField().blur();nameField().style.display='none';intents.textBox=null;}
    g.fillStyle(0x080b10,.88).fillRect(0,0,w,h);metalPanel(g,left,top,b.w,b.h,'recess');
    this.panelClose={x:left+b.w-26,y:top+24,w:44,h:40};metalPanel(g,this.panelClose.x-22,top+4,44,40);text(this,this.panelClose.x,top+24,'×',23).setOrigin(.5).setDepth(102);
    const label=(x:number,y:number,s:string,size=12,c='#dfe8ff')=>text(this,x,y,s,size,c).setOrigin(.5).setDepth(102);
    const button=(x:number,y:number,w:number,s:string,on=false)=>{const box={x,y,w,h:44};menuButtonFace(g,box,on?'selected':'secondary');label(x,y,s,13).setFontStyle('bold');return box;};
    titleType(label(left+18,top+23,this.utility==='news'?"What's new":this.utility==='settings'?'Settings':this.utility==='share'?'Share':this.codeMode?'Recover account':'Account',18)).setOrigin(0,.5);
    if(this.utility==='news'){
      const small=b.h<380,size=small?10:12,gap=small?15:20;let y=top+(small?50:60);
      for(const [head,body] of NEWS){
        label(left+20,y,head,size,'#e7ebee').setOrigin(0,0);
        const t=label(left+20+(small?62:78),y,body,size,'#dfe8ff').setOrigin(0,0).setWordWrapWidth(b.w-(small?96:116));
        y+=Math.max(gap,t.height+(small?4:7));
      }
    }else if(this.utility==='settings'){
      const opts=new URLSearchParams(location.search), full=hangarCraneAvailable(this);
      const reasons:Record<string,string>={timeout:'Startup stalled',context:'Graphics reset',error:'Startup error'};
      const reason=opts.get('renderer')==='canvas'?reasons[opts.get('fallback')??'']??'Canvas requested':
        opts.get('rocks3d')==='0'?'3D disabled':'WebGL2 unavailable';
      const mode=full?(rocks3dAvailable(this)?'Full 3D · WebGL2':'3D hangar · 2D rocks'):'Compatibility · '+reason;
      const canRetry=!full||opts.get('rocks3d')==='0';
      const status=label(left+b.w-60,top+(canRetry?16:23),mode,11,full?'#8fe9d4':'#ffcc8d').setOrigin(1,.5);
      status.setScale(Math.min(1,(b.w-163)/status.width));
      if(canRetry){
        label(left+b.w-60,top+32,'RETRY 3D ↻',11,'#94e5ff').setOrigin(1,.5);
        this.retry3D={x:left+b.w-116,y:top+24,w:120,h:44};
      }
      // Objective tags in flight (owner, 17 December 2026): on by default, switched off here.
      const objectiveRow=(y:number)=>{
        label(left+24,y,'Objective tags',12,'#dfe8ff').setOrigin(0,.5);
        this.objectiveButtons=[true,false].map((on,i)=>({on,...button(left+b.w-24-74*(1.5-i)-4*(1-i),y,70,on?'ON':'OFF',(loadSave().objectiveTags!==false)===on)}));
      };
      // Real tabs (owner, 17 December 2026): one rail, the active tab opens into the panel below.
      const tabIds=['clan','controls','sound'] as const,tabX=left+16,tabW=(b.w-32)/tabIds.length;
      menuTabs(g,tabX,top+56,b.w-32,36,tabIds.length,tabIds.indexOf(this.settingsTab),top+b.h-12);
      this.settingsTabs=tabIds.map((id,i)=>{
        const on=this.settingsTab===id,x=tabX+tabW*(i+.5);
        label(x,top+75,id==='clan'?'CLAN':id==='controls'?'CONTROLS':'SOUND',13,on?'#ffffff':'#8fa2b4').setFontStyle('bold');
        return{id,x,y:top+74,w:tabW,h:44};
      });
      if(this.settingsTab==='sound'){
        const gap = Math.min(52, (b.h - 102) / 3);
        const right = left + b.w - 16;
        for (const [i, channel] of (['music','sfx'] as const).entries()) {
          const { level, muted } = channelState(channel);
          const y = top + 99 + gap * (i + .5);
          const center = left + (b.w - 78) * .58;
          label(left+16,y,channel === 'music' ? 'Music' : 'SFX',13).setOrigin(0,.5);
          label(center,y-5,level+'%',13,muted ? '#9fb5c7' : '#94e5ff');
          g.fillStyle(0x344151).fillRect(center-24,y+9,48,4);
          g.fillStyle(muted ? 0x8794a1 : 0x65daf9).fillRect(center-24,y+9,48*level/100,4);
          for (const action of [-1,1] as const) {
            this.soundButtons.push({channel,action,...button(center+action*53,y,44,action<0?'−':'+')});
          }
          this.soundButtons.push({channel,action:0,...button(right-36,y,72,muted?'UNMUTE':'MUTE',muted)});
        }
        this.soundButtons.push({channel:'master',action:0,...button(b.x,top+99+gap*2.5,b.w-32,
          (isMuted()?'UNMUTE ALL':'MUTE ALL')+intents.label('   [M]',''),isMuted())});
      }else if(this.settingsTab==='clan'){
        label(b.x,top+110,'Clan is optional outside Warzone.',11,'#9fb5c7');const bw=(b.w-40)/3;
        this.clanButtons=[{id:0,name:'NONE'},...CLANS].map((c,i)=>({id:c.id,...button(left+20+bw*(i+.5),top+151,bw-6,c.name.toUpperCase(),(loadSave().clan??0)===c.id)}));
      }else if(intents.touch){
        // Phone FIRE button (owner, 6 December 2026): hold, toggle on/off, or auto-fire on a target.
        label(b.x,top+107,'Drag to steer. Choose how to fire.',11,'#9fb5c7');const fw=(b.w-40)/3;
        this.fireModeButtons=(['hold','toggle','auto'] as const).map((mode,i)=>({mode,...button(left+20+fw*(i+.5),top+146,fw-6,mode.toUpperCase(),intents.fireMode===mode)}));
        objectiveRow(top+228);
        label(b.x,top+185,intents.fireMode==='hold'?'Hold Fire to shoot. Hold the rocket for Boosters.':intents.fireMode==='toggle'?'Tap once to start shooting, again to stop.':'Shoots when your aim help has a target; hold to force.',10,'#9fb5c7').setWordWrapWidth(b.w-32);
      }
      else{
        label(b.x,top+107,'Steering',10,'#9fb5c7');
        this.controlButtons=(['marker','craft'] as const).map((id,i)=>({id,...button(b.x+(i?1:-1)*b.w*.22,top+135,b.w*.4,id==='marker'?'MOUSE':'KEYBOARD',intents.scheme===id)}));
        label(b.x,top+166,'Key hints',10,'#9fb5c7');this.hintButtons=[true,false].map((on,i)=>({on,...button(b.x+(i?1:-1)*b.w*.22,top+194,b.w*.4,on?'ON':'OFF',(loadSave().keyHints!==false)===on)}));
        objectiveRow(top+242);
      }
    }else if(this.utility==='account'){
      if(this.codeMode){
        label(b.x,top+56,'Enter your recovery code.',11,'#9fb5c7');this.drawName(b.x,top+107,b.w-40,'RECOVERY CODE',101);
        this.nameText.setDepth(102);this.nameFrame.setDepth(101);this.restoreButton=button(b.x,top+158,b.w-40,this.recoveryPending?'CHECKING…':'RECOVER');
        if(this.accountNote)label(b.x,top+194,this.accountNote,11,'#e7ebee').setWordWrapWidth(b.w-32);
      }else{
        this.drawName(b.x,top+88,b.w-40,'PILOT',101);this.nameText.setDepth(102);this.nameFrame.setDepth(101);
        label(b.x,top+126,this.accountNote||'Recovery code',10,'#9fb5c7');label(b.x,top+148,loadSave().account?.recovery??'Unavailable',12);
        this.restoreButton=button(b.x,top+190,b.w-40,'RECOVER ACCOUNT');
      }
    }else{
      const size=Math.floor(Math.min(150,b.h-116)),x=b.x,y=top+44+size/2,qr=QRCode.create(SHARE_URL,{errorCorrectionLevel:'M'}),n=qr.modules.size+8,cell=size/n;
      g.fillStyle(0xffffff,1).fillRoundedRect(x-size/2,y-size/2,size,size,4);g.fillStyle(0x05070d,1);
      for(let row=0;row<qr.modules.size;row++)for(let col=0;col<qr.modules.size;col++)if(qr.modules.get(row,col))g.fillRect(x-size/2+(col+4)*cell,y-size/2+(row+4)*cell,Math.ceil(cell),Math.ceil(cell));
      label(x,y+size/2+8,'Scan to join',11,'#9fb5c7');const copy=button(b.x,top+b.h-34,b.w-40,'');
      this.shareHint=label(copy.x,copy.y,'Copy link',12);this.shareBox={x,y,size};intents.copyZone={zone:{x:b.x,y:top+44+(b.h-56)/2,hw:(b.w-40)/2,hh:(b.h-56)/2},text:SHARE_URL};
    }
  }

  /** Pilots on each planet, from the server; refreshed every few seconds while the menu is open. */
  private counts: Record<string, number> | null = null;
  /** Warzone round state from the planet list, and the auto-join request (owner, 17 November 2026). */
  private war: WarStatus | null = null;
  private notifyWar = false;
  private countsAt = -1e9;
  private async pollCounts(): Promise<void> {
    try {
      const url = serverOrigin().replace(/^ws/, 'http') + '/planets';
      const r = await fetch(url, { cache: 'no-store' });
      const j = r.ok ? ((await r.json()) as { planets: Record<string, number>; status?: Record<string, WarStatus> }) : null;
      this.counts = j?.planets ?? null;
      this.war = j?.status?.warzone ?? null;
    } catch {
      this.counts = null;this.war=null;
    }
    if (!this.scene.isActive()) return;
    this.showCounts();
    // Auto-join: warp in as soon as the Warzone opens (the map stays open meanwhile).
    if (this.notifyWar && this.stellarMap && this.selectedPlanet==='warzone' && this.war && warLabel(this.war).open && (loadSave().clan ?? 0)) {
      this.notifyWar = false;
      goImmersive(intents.touch);
      this.launchTo('warzone');
    }
  }

  /** The real player counts shown under the globes (test hook). */
  countLabels(): Record<string, string> {
    return Object.fromEntries(PLANETS.map(p => {
      const n = this.counts?.[p.id];
      return [p.id, n === undefined || n < 0 ? 'Players unavailable' : `${n} ${n === 1 ? 'player' : 'players'}`];
    }));
  }

  private showCounts(): void {
    this.stellarMap?.setCounts(this.counts, this.war);
  }

  private openUtility(next:'settings'|'account'|'share'|'news'|null):void{
    if(!this.codeMode)writeSave({name:cleanName(nameField().value)});
    nameField().blur();this.utility=next;this.codeMode=false;this.accountNote='';nameField().value=loadSave().name??'';this.layout();revealMenuScreen(this);
  }

  /**
   * Launch sequence (owner, 13 December 2026): warping out from the title returns to the hangar, turns
   * the ship to the launch ramp and flies it out, fades to black and hands its heading to the flight
   * scene, whose hyperspace keeps moving the same way. Any tap or key skips to the fade. Relaunching
   * from a run (play again, drop in again) never plays it and starts in hyperspace.
   */
  private launching:{ignited?:boolean;planet:PlanetId;at:number;from:number;heading:number;x:number;y:number;scale:number;sx:number;sy:number;fadeAt:number;endAt:number;gfx:Phaser.GameObjects.Graphics}|null=null;
  private launchTo(planet:PlanetId):void{
    if(this.mapOpen){this.stellarMap?.destroy();this.stellarMap=null;this.mapOpen=false;this.notifyWar=false;this.layout();}
    const heading=this.crane?.launchHeading??clientTune.render.launchAngleDeg*Math.PI/180;
    const hero=this.heroPreview;
    if(!hero?.active||window.matchMedia('(prefers-reduced-motion: reduce)').matches){this.scene.start('flight',{planet,launch:heading});return;}
    nameField().blur();nameField().style.display='none';intents.drainTaps();
    hero.setDepth(2); // the launching ship flies over the gantry and crane
    const shadow=this.children.getByName('hero-shadow') as Phaser.GameObjects.Container|null;
    this.launching={planet,at:this.time.now,from:previewSpinAngle(this.time.now),heading,x:hero.x,y:hero.y,scale:hero.scaleX,sx:shadow?.x??hero.x,sy:shadow?.y??hero.y,fadeAt:-1,endAt:-1,gfx:this.add.graphics().setDepth(1.99)};
  }
  private stepLaunch(time:number):void{
    const L=this.launching!,t=clientTune.render,age=time-L.at,hero=this.heroPreview;
    const go=()=>{this.launching=null;this.scene.start('flight',{planet:L.planet,launch:L.heading});};
    if(!hero?.active){go();return;}
    const fade=(ms:number)=>{if(L.fadeAt>=0)return;L.fadeAt=time;L.endAt=time+ms;this.cameras.main.fadeOut(ms,0,0,0);};
    // Skip: any tap or key goes straight to the fade.
    if(intents.drainTaps().length||intents.consume('primary')||intents.consume('warp')||intents.consume('pause'))fade(160);
    if(L.endAt>=0&&time>=L.endAt){go();return;}
    // 1. Turn on the pad to face the ramp, from wherever the idle spin had it.
    const turn=Math.min(1,age/t.launchTurnMs),ease=turn*turn*(3-2*turn);
    const delta=((rigAngle(L.heading)-L.from+540)%360)-180,angle=L.from+delta*ease;
    // 2. Lift and accelerate out along the ramp, off the screen.
    const run=Math.max(0,age-t.launchTurnMs)/t.launchRunMs,{w,h}=logicalSize();
    const dist=Math.hypot(w,h)*1.05*Math.pow(Math.min(run,1.3),2.4),dx=Math.cos(L.heading),dy=Math.sin(L.heading);
    const lift=1+.14*Math.min(1,run*2.2);
    hero.setData('angle',angle).setPosition(L.x+dx*dist,L.y+dy*dist).setScale(L.scale*lift);
    const shadow=this.children.getByName('hero-shadow') as Phaser.GameObjects.Container|null;
    if(shadow?.active)shadow.setData('angle',angle).setPosition(L.sx+dx*dist*.92,L.sy+dy*dist*.92).setAlpha(.62*Math.max(0,1-run*2.4));
    // Engine flame behind the ship, growing with speed.
    const g=L.gfx.clear();
    if(run>0){
      if (!L.ignited) { L.ignited = true; play('boost'); }
      const k=Math.min(1,run*1.6),size=hero.getBounds().width*.5/lift,len=(size*.6+size*2.6*k);
      const rx=hero.x-dx*size*.42,ry=hero.y-dy*size*.42,px=-dy,py=dx,wid=size*(.16+.08*k);
      for(const [c,a,s] of [[0x2fb7ff,.35,1.6],[0x7fe9ff,.55,1],[0xffffff,.85,.45]] as const){
        g.fillStyle(c,a*Math.min(1,run*4)).fillTriangle(rx+px*wid*s,ry+py*wid*s,rx-px*wid*s,ry-py*wid*s,rx-dx*len*s,ry-dy*len*s);
      }
    }
    // 3. Fade to black as it leaves; the flight scene opens in hyperspace moving the same way.
    if(age>=t.launchTurnMs+t.launchRunMs-t.launchFadeMs)fade(t.launchFadeMs);
  }

  update(time: number): void {
    intents.consume('shop');intents.consume('board');
    // Nothing laid out yet (or a layout was interrupted): never touch destroyed text objects.
    if(!this.nameText?.active){intents.drainTaps();return;}
    if(menuScreenLeaving(this)){intents.drainTaps();return;}
    if(!this.utility&&!this.mapOpen){this.updateHangar(time);this.updateLight(time);this.crane?.updateFallback(time);}
    if(this.launching){this.stepLaunch(time);return;}
    if(this.landingPress){
      const {button,started,action}=this.landingPress;
      const progress=(time-started)/115;
      intents.drainTaps();
      if(progress<1){menuPressFace(this.pressGraphic,button,Math.max(0,progress));return;}
      this.landingPress=null;
      this.pressGraphic.clear();
      action();
      return;
    }
    this.stellarMap?.update(time);
    if (!this.mapOpen && !this.utility && this.warpButton) {
      const b = this.warpButton, pulse = .5 + .5 * Math.sin(time / 330);
      const x=b.x-b.w/2,y=b.y-b.h/2;
      this.warpPulse.clear().lineStyle(2,menuIce,.35+pulse*.55);
      const pointer=intents.mouse;
      if(pointer&&!intents.touch){
        const hover=[b,this.hangarButton,this.tutorialButton,...this.utilityButtons].find(r=>r&&Math.abs(r.x-pointer.x)<=r.w/2&&Math.abs(r.y-pointer.y)<=r.h/2);
        if(hover){
          const l=hover.x-hover.w/2,t=hover.y-hover.h/2;
          const colour=actionTint[hover===b?'warp':hover===this.hangarButton?'hangar':hover===this.tutorialButton?'learn':'id' in hover?String(hover.id):'warp']??menuIce;
          this.warpPulse.fillStyle(colour,.16).fillRect(l+4,t+4,hover.w-8,hover.h-8);
          this.warpPulse.lineStyle(2,colour).lineBetween(l+5,t+hover.h-3,l+hover.w-12,t+hover.h-3);
        }
      }
      this.warpPulse.lineStyle(2,menuIce,.18+pulse*.45).strokeEllipse(x+b.w-b.h*.73,b.y,b.h*.54,b.h*.8);
    }
    const closeMap = intents.consume('pause');
    if (this.mapOpen && closeMap) {if(this.stellarMap?.dismissInfo())return;this.mapOpen = false;this.notifyWar=false; this.layout();revealMenuScreen(this); return; }
    if(this.utility&&closeMap){this.openUtility(null);return;}
    const copied = intents.consume('copied');
    const failed = intents.consume('copyFailed');
    if (this.shareHint?.active && (copied || failed)) {
      this.shareHint.setText(copied ? 'Link copied!' : SHARE_URL.replace('https://', '')).setColor(copied ? '#7dff9a' : '#e7ebee');
      this.shareHintUntil = time + (copied ? 1800 : 6000);
    }
    if (this.shareHint?.active && this.shareHintUntil && time > this.shareHintUntil) {
      this.shareHint.setText('Copy link').setColor('#8fa2c8');
      this.shareHintUntil = 0;
    }
    if (time - this.countsAt > clientTune.net.planetCountRefreshMs) {
      this.countsAt = time;
      void this.pollCounts();
    }
    const input = nameField();
    const editing = document.activeElement === input;
    const caret = editing && Math.floor(time / 500) % 2 === 0 ? '|' : '';
    if (this.codeMode) {
      const code = input.value.toUpperCase();
      this.nameText.setText(code || editing ? code + caret : 'Tap to type your code').setColor(code || editing ? '#e7ebee' : '#a6adb4');
    }
    const name = this.codeMode ? loadSave().name ?? '' : cleanName(input.value);
    if (!this.codeMode) this.nameText.setText(name || editing ? name + caret : 'Pilot name').setColor(name || editing ? '#e8f0ff' : '#a6adb4');
    let shown=this.nameText.text;while(this.nameText.width>this.nameBox.w-(this.utility?20:84)&&shown.length>1){shown=shown.slice(1);this.nameText.setText('…'+shown);}
    this.nameFrame.setStrokeStyle(1, editing ? metal.steel : this.utility?metal.seam:metal.well);
    for (const t of intents.drainTaps()) {
      if (this.stellarMap) {
        const action = this.stellarMap.tap(t.x, t.y);
        if (action?.kind === 'close') { this.mapOpen = false;this.notifyWar=false; this.layout();revealMenuScreen(this); return; }
        if (action?.kind === 'select'){this.selectedPlanet=action.planet;if(action.planet!=='warzone'){this.notifyWar=false;this.stellarMap.notify=false;}}
        if(action?.kind==='chooseSide'){writeSave({name,clan:action.clan});this.layout();return;}
        if (action?.kind === 'joinAs') {
          writeSave({ name, clan: action.clan }); goImmersive(intents.touch);
          this.launchTo('warzone'); return;
        }
        if (action?.kind === 'notify') {
          this.notifyWar = !this.notifyWar;
          this.layout();
          return;
        }
        if (action?.kind === 'warp') {
          writeSave({ name }); goImmersive(intents.touch);
          // The Arena starts in its lobby (owner, 29 November 2026), never straight in a room.
          if (action.planet === 'arena') { this.scene.start('arena-lobby'); return; }
          this.launchTo(action.planet); return;
        }
        continue;
      }
      const hit=(b:{x:number;y:number;w:number;h:number}|null)=>!!b&&Math.abs(t.x-b.x)<=b.w/2&&Math.abs(t.y-b.y)<=b.h/2;
      if(this.utility){
        const frame=menuDialog(logicalSize().w,logicalSize().h);
        if(hit(this.panelClose)||!hit(frame)){this.openUtility(null);return;}
        if(hit(this.retry3D)){
          const url=new URL(location.href);
          for(const key of ['renderer','fallback','rocks3d'])url.searchParams.delete(key);
          url.searchParams.delete('planet');
          location.replace(url.href);
          return;
        }
        const tab=this.settingsTabs.find(hit);if(tab){this.settingsTab=tab.id;this.layout();return;}
        const clan=this.clanButtons.find(hit);if(clan){writeSave({clan:clan.id});this.layout();return;}
        const controls=this.controlButtons.find(hit);if(controls){intents.setScheme(controls.id);this.layout();return;}
        const hints=this.hintButtons.find(hit);if(hints){writeSave({keyHints:hints.on});this.layout();return;}
        const objective=this.objectiveButtons.find(hit);if(objective){writeSave({objectiveTags:objective.on});play('tap');this.layout();return;}
        const sound=this.soundButtons.find(hit);
        if(sound){
          if(sound.channel==='master') setMuted(!isMuted());
          else changeChannel(sound.channel,sound.action);
          if(sound.channel!=='music') play('tap');
          this.layout();return;
        }
        const fire=this.fireModeButtons.find(hit);if(fire){intents.setFireMode(fire.mode);play('tap');this.layout();return;}
        if(hit(this.restoreButton)){if(this.codeMode)void this.submitCode();else{writeSave({name});this.codeMode=true;this.accountNote='';input.value='';this.layout();}return;}
        continue;
      }
      const utility=this.utilityButtons.find(hit);
      if(utility){this.activateLanding(utility,()=>this.openUtility(utility.id as 'settings'|'account'|'share'));return;}
      const n = this.nameBox;
      // Taps on the name box belong to the text field over it.
      if (Math.abs(t.x - n.x) <= n.w / 2 && Math.abs(t.y - n.y) <= n.h / 2) continue;
      const hb = this.hangarButton;
      if (hb && !this.codeMode && Math.abs(t.x - hb.x) <= hb.w / 2 && Math.abs(t.y - hb.y) <= hb.h / 2) {
        writeSave({ name });
        this.activateLanding(hb,()=>leaveMenuScreen(this,()=>this.scene.start('hangar',{credits:this.credits,unlocks:this.unlocks})));
        return;
      }
      const tb = this.tutorialButton;
      if (tb && !this.codeMode && Math.abs(t.x - tb.x) <= tb.w / 2 && Math.abs(t.y - tb.y) <= tb.h / 2) {
        writeSave({ name });
        this.activateLanding(tb,()=>leaveMenuScreen(this,()=>this.scene.start('lessons')));
        return;
      }
      const b = this.warpButton;
      if (b && !this.codeMode && Math.abs(t.x - b.x) <= b.w / 2 && Math.abs(t.y - b.y) <= b.h / 2) {
        writeSave({ name });
        this.activateLanding(b,()=>{this.mapOpen=true;this.selectedPlanet=null;this.layout();revealMenuScreen(this);});
        return;
      }
    }
    if (!this.codeMode && !editing && (loadSave().name ?? '') !== name) writeSave({ name });
  }
}
