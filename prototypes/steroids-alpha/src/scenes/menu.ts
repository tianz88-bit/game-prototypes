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
import { SHARE_URL, logicalSize, serverOrigin, toCss } from '../base';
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
import { actionBadge, actionTint, drawMenuStage, menuButtonFace, menuHangar, menuIce, menuPressFace, utilityIcon, warpFace } from '../render/menuArt';
import { StellarMap, warLabel } from '../render/stellarMap';
import { wallet } from '../render/credits';
import { rocks3dAvailable } from '../render/rocks3d';
import { HangarCrane3D, hangarCraneAvailable } from '../render/hangarCrane3d';
import { play } from '../audio/sfx';
import { chatTab, controlsTab, feedbackTab, settingsHeight, settingsTabs, soundTab } from './settingsPanel';
import type { Hit, PanelKit } from './settingsPanel';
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
const NEWS_ID = 'survival-1';
const NEWS: [string, string][] = [
  ['SURVIVAL', 'Find the ? on the Warp map. Survive 20 minutes alone against the Veyr.'],
  ['FLIGHT', 'Aim to auto-fire. Collect minerals to level up. Time stops while you pick a card.'],
  ['PRIMES', 'Every fifth wave, hunt the orange ships for repairs.'],
  ['SCORE', 'Chain kills within 8 seconds. Beat your best on this device. No warp or bank rewards.'],
];

/** A phone or tablet screen (coarse primary pointer), whichever device was used last. */
const touchScreen=():boolean=>typeof matchMedia==='function'&&matchMedia('(pointer: coarse)').matches;

export class MenuScene extends Phaser.Scene {
  buttons: MenuButton[] = [];
  nameBox = { x: 0, y: 0, w: 0, h: 0 };
  clanButtons: { id: number; x: number; y: number; w: number; h: number }[] = [];
  private nameText!: Phaser.GameObjects.Text;
  private nameFrame!: Phaser.GameObjects.Rectangle;
  warpButton: { x: number; y: number; w: number; h: number } | null = null;
  stellarMap: StellarMap | null = null;
  private mapOpen = false;
  private selectedPlanet: PlanetId | 'survival' | null = null;
  /** Tutorial planet (owner, 16 November 2026): single player, from the menu only. */
  private tutorialButton: { x: number; y: number; w: number; h: number } | null = null;
  utility:'settings'|'account'|'share'|'news'|null=null;
  utilityButtons:{id:string;x:number;y:number;w:number;h:number}[]=[];
  panelClose:{x:number;y:number;w:number;h:number}|null=null;
  restoreButton:{x:number;y:number;w:number;h:number}|null=null;
  /** Settings tabs and the Controls and Sound tabs' controls (settingsPanel.ts). */
  settingsHits:Hit[]=[];
  private retry3D:MenuRect|null=null;
  settingsTab:'clan'|'controls'|'sound'|'chat'|'feedback'='clan';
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
  private shareHintText={idle:'Copy link',copied:'Link copied!',failed:''};
  /** Why the last run ended (server or game update), shown over the hangar for a few seconds. */
  private notice:{text:string;until:number}|null=null;
  private noticeObjs:Phaser.GameObjects.GameObject[]=[];

  init(data?:{notice?:string}):void{
    this.notice=data?.notice?{text:data.notice,until:performance.now()+9000}:null;
  }

  constructor() {
    super('menu');
  }

  private reviewRigs?: (time:number)=>void;
  create(): void {
    if(import.meta.env.VITE_FLEET_LAB==='1'&&['rigs','formation','wing'].includes(new URLSearchParams(location.search).get('trial')??'')){
      void import('./capitalLab').then(({capitalLab})=>{if(this.scene.isActive())this.reviewRigs=capitalLab(this);});
      return;
    }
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
    const trial=new URLSearchParams(location.search).get('trial');
    if(import.meta.env.VITE_FLEET_LAB==='1'&&(trial==='carrier'||trial==='kestrel'||trial==='puffin'||trial==='spread'||trial==='missiles')){
      history.replaceState(null,'',location.pathname);
      this.scene.start('flight',{planet:'alpha',survival:true,trial});return;
    }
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
      this.accountNote = 'Account restored on this device';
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
    Object.assign(f.style,{display:'block',left:`${toCss(x-w/2)}px`,top:`${toCss(y-height/2)}px`,width:`${toCss(w)}px`,height:`${toCss(height)}px`});
    intents.textBox={zone:{x,y,hw:w/2,hh:height/2},field:f};
  }

  private layout():void{
    // Zero-size frame at boot: lay out on the next real resize (the 'dpr' event) instead.
    {const {w,h}=logicalSize();if(w<16||h<16)return;}
    this.stellarMap?.destroy();this.stellarMap=null;this.crane?.destroy();this.crane=null;
    this.children.getAll().forEach(child=>child.destroy());fitCamera(this);
    this.noticeObjs=[];this.time.delayedCall(0,()=>this.drawNotice());
    // Lay out by the kind of screen, not by the last input (owner, 18 December 2026: on a foldable the
    // hangar changed layout after a run played with a gamepad, because the last input stopped being touch).
    const {w,h}=logicalSize(),l=landingLayout(w,h,touchScreen()),g=this.add.graphics();
    this.buttons=[];this.clanButtons=[];this.settingsHits=[];this.retry3D=null;this.panelClose=null;this.restoreButton=null;this.shareBox=null;this.accountButton=null;this.hangarButton=null;this.evolutionButton=null;this.heroPreview=null;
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
    const b=menuDialog(w,h);if(this.utility==='settings')b.h=Math.min(b.h,settingsHeight(this.settingsTab));const left=b.x-b.w/2,top=b.y-b.h/2,g=this.add.graphics().setDepth(100);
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
      // Controls and Sound are shared with the in-flight menu (settingsPanel.ts).
      const kit:PanelKit={g,label,button,x:b.x,left,top,w:b.w,h:b.h};
      this.settingsHits=settingsTabs(kit,['clan','controls','sound','chat','feedback'] as const,this.settingsTab,(id)=>{this.settingsTab=id;});
      if(this.settingsTab==='sound')this.settingsHits.push(...soundTab(kit));
      else if(this.settingsTab==='chat')this.settingsHits.push(...chatTab(kit));
      else if(this.settingsTab==='feedback')this.settingsHits.push(...feedbackTab(kit,()=>{play('tap');this.scene.launch('feedback',{scene:'menu',onClose:()=>{intents.drainTaps();intents.consume('pause');}});this.scene.bringToTop('feedback');}));
      else if(this.settingsTab==='clan'){
        label(b.x,top+110,'Clan is optional outside Warzone.',11,'#9fb5c7');const bw=(b.w-40)/3;
        this.clanButtons=[{id:0,name:'NONE'},...CLANS].map((c,i)=>({id:c.id,...button(left+20+bw*(i+.5),top+151,bw-6,c.name.toUpperCase(),(loadSave().clan??0)===c.id)}));
      }else this.settingsHits.push(...controlsTab(kit));
    }else if(this.utility==='account'){
      // Clearer account and recovery (owner, 18 December 2026): say what the account holds, show the
      // code in its own copyable box with what it is for, and give recovery its own explained step.
      const small=b.h<330,note=this.accountNote,bad=/not|unavailable|error|try again/i.test(note);
      if(this.codeMode){
        label(b.x,top+56,'Enter the recovery code from your other device.',11,'#dfe8ff').setWordWrapWidth(b.w-40);
        label(b.x,top+74,'This device then uses that account. Save this device\'s code first if you need it.',10,'#9fb5c7').setWordWrapWidth(b.w-40);
        this.drawName(b.x,top+(small?126:132),b.w-40,'RECOVERY CODE',101);
        this.nameText.setDepth(102);this.nameFrame.setDepth(101);this.restoreButton=button(b.x,top+(small?178:186),b.w-40,this.recoveryPending?'CHECKING…':'RECOVER');
        if(note)label(b.x,top+(small?214:226),note,11,bad?'#ff9a8a':'#e7ebee').setWordWrapWidth(b.w-32);
      }else{
        const d=small?-14:0;
        if(!small)label(b.x,top+56,'Name, credits and unlocks live in this account.',10,'#9fb5c7').setWordWrapWidth(b.w-40);
        this.drawName(b.x,top+104+d,b.w-40,'PILOT',101);this.nameText.setDepth(102);this.nameFrame.setDepth(101);
        label(b.x,top+140+d,`Credits ${this.credits===null?'…':this.credits.toLocaleString('en-US')}  ·  ${this.unlocks.length} unlock${this.unlocks.length===1?'':'s'}`,12,'#e7ebee');
        const code=loadSave().account?.recovery,cy=top+(small?174:186)+d,bw=b.w-40;
        metalPanel(g,b.x-bw/2,cy-24,bw,48,'recess');
        this.shareHint=label(b.x,cy-12,code?'RECOVERY CODE · TAP TO COPY':'RECOVERY CODE',10,'#8fa2c8');this.shareHintText={idle:this.shareHint.text,copied:'Code copied!',failed:'Copy failed · write the code down'};
        label(b.x,cy+8,code??'Not ready yet · the bank is unreachable',code?15:11,'#e8f0ff').setFontStyle(code?'bold':'normal');
        if(code)intents.copyZone={zone:{x:b.x,y:cy,hw:bw/2,hh:24},text:code};
        label(b.x,cy+(small?36:40),note||'Keep it private. Enter it on another device to move this account there.',10,note?(bad?'#ff9a8a':'#7dff9a'):'#9fb5c7').setWordWrapWidth(b.w-40);
        this.restoreButton=button(b.x,Math.min(top+b.h-30,cy+(small?80:92)),b.w-40,'USE A RECOVERY CODE');
      }
    }else{
      const size=Math.floor(Math.min(150,b.h-116)),x=b.x,y=top+44+size/2,qr=QRCode.create(SHARE_URL,{errorCorrectionLevel:'M'}),n=qr.modules.size+8,cell=size/n;
      g.fillStyle(0xffffff,1).fillRoundedRect(x-size/2,y-size/2,size,size,4);g.fillStyle(0x05070d,1);
      for(let row=0;row<qr.modules.size;row++)for(let col=0;col<qr.modules.size;col++)if(qr.modules.get(row,col))g.fillRect(x-size/2+(col+4)*cell,y-size/2+(row+4)*cell,Math.ceil(cell),Math.ceil(cell));
      label(x,y+size/2+8,'Scan to join',11,'#9fb5c7');const copy=button(b.x,top+b.h-34,b.w-40,'');
      this.shareHint=label(copy.x,copy.y,'Copy link',12);this.shareHintText={idle:'Copy link',copied:'Link copied!',failed:SHARE_URL.replace('https://', '')};this.shareBox={x,y,size};intents.copyZone={zone:{x:b.x,y:top+44+(b.h-56)/2,hw:(b.w-40)/2,hh:(b.h-56)/2},text:SHARE_URL};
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

  /** What the gamepad cursor snaps between on the screen showing now (padFocus.ts). */
  private focusTargets():(MenuRect|null|undefined)[]{
    if(this.mapOpen&&this.stellarMap)return this.stellarMap.focusTargets();
    if(this.utility){
      const copy=intents.copyZone?.zone;
      return [this.panelClose,this.retry3D,...this.settingsHits,...this.clanButtons,this.restoreButton,
        this.nameBox.w>0?this.nameBox:null,copy?{x:copy.x,y:copy.y,w:copy.hw*2,h:copy.hh*2}:null];
    }
    return [this.hangarButton,this.tutorialButton,this.warpButton,...this.utilityButtons,this.nameBox.w>0?this.nameBox:null];
  }

  private drawNotice():void{
    this.noticeObjs.forEach(o=>o.destroy());this.noticeObjs=[];
    if(!this.notice||performance.now()>this.notice.until||this.mapOpen)return;
    const {w}=logicalSize(),size=Math.max(12,Math.min(16,w/28)),t=text(this,w/2,18,this.notice.text,size,css(metal.light)).setOrigin(.5,0).setDepth(1001).setWordWrapWidth(Math.min(520,w-40)).setAlign('center');
    const bg=this.add.rectangle(w/2,18-8,t.width+28,t.height+16,0x1a0f14,.92).setOrigin(.5,0).setStrokeStyle(1,0xff6a6a,.8).setDepth(1000);
    this.noticeObjs=[bg,t];
  }

  update(time: number): void {
    if(this.reviewRigs){this.reviewRigs(time);return;}
    if(this.noticeObjs.length&&this.notice&&performance.now()>this.notice.until){this.noticeObjs.forEach(o=>o.destroy());this.noticeObjs=[];this.notice=null;}
    intents.consume('shop');intents.consume('board');
    if(this.scene.isActive('feedback'))return; // the feedback form has the input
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
    intents.setFocus(this.focusTargets());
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
      this.shareHint.setText(copied ? this.shareHintText.copied : this.shareHintText.failed).setColor(copied ? '#7dff9a' : '#e7ebee');
      this.shareHintUntil = time + (copied ? 1800 : 6000);
    }
    if (this.shareHint?.active && this.shareHintUntil && time > this.shareHintUntil) {
      this.shareHint.setText(this.shareHintText.idle).setColor('#8fa2c8');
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
        if(action?.kind==='inspectSurvival'){this.selectedPlanet='survival';this.notifyWar=false;this.stellarMap.notify=false;continue;}
        if(action?.kind==='survival'){writeSave({name});goImmersive(intents.touch);this.scene.start('flight',{planet:'alpha',survival:true,owned:this.unlocks});return;}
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
        const setting=this.settingsHits.find(hit);if(setting){setting.act();this.layout();return;}
        const clan=this.clanButtons.find(hit);if(clan){writeSave({clan:clan.id});this.layout();return;}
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
