import {RESOURCE_ART,resourceGlyph} from './resources';
import type {PickupKind} from '../../sim/pickups';
import type Phaser from 'phaser';
import type { ShipState } from '../../sim/ship';
import { maxShield, hullCapacity, mineralBalance, walletCap, haulBonus, haulBonusNext, dashMeter, canDash, magazine, shotsLeft } from '../../sim/ship';
import { levelsEarned, xpForLevel, pendingPicks } from '../../sim/levels';
import { TUNE } from '../../sim/tune';
import { text } from '../scenes/common';
import { panel, css, UI } from './ui';
import { upgradeTotal } from '../../sim/chassis';
import { clientTune } from '../clientTune';

/** Screen-space silhouette clearance, supplied by the existing projected ship rig. */
export interface CombatHudAnchor {x:number;y:number;radius:number;visible:boolean;}
export const classicCombatHud = new URLSearchParams(window.location.search).get('combatHud') === 'classic';
const clamp=(v:number):number=>Math.max(0,Math.min(1,v));

/** Two quiet instrument halves around the pilot; informational only, with no touch hit area. */
export class CombatHud {
  private labels: Phaser.GameObjects.Text[];
  private icons:Phaser.GameObjects.Image[];
  /**
   * Quiet ring (owner, 10 December 2026): each instrument shows only while it is in play, so it appears
   * the moment its action happens (hit, fire, dash) and fades out a moment after it is full again.
   * Values are when each was last not full (scene ms).
   */
  private busyAt={hull:-1e9,heat:-1e9,dash:-1e9};
  /** XP bar: the fraction drawn (eases toward the real one), the level it belongs to, and when it last grew. */
  private xpShown=-1;private xpLevel=-1;private xpGainAt=-1e9;private xpLastNow=0;
  /**
   * Capacity growth (owner, 19 December 2026): when a level raises the shield's capacity or the guns'
   * shots, the meter shows, drops to the old capacity as a shorter arc, then grows back out to its full
   * length, the gained part glowing. cap: the capacity last seen; from: old/new share; at: growth start.
   */
  private grow={shield:{cap:-1,from:1,at:-1e9},heat:{cap:-1,from:1,at:-1e9}};
  private growth(kind:'shield'|'heat',cap:number,now:number):{span:number;from:number;glow:number;active:boolean}{
    const g=this.grow[kind],t=clientTune.render;
    if(g.cap>0&&cap>g.cap+1e-6){g.from=g.cap/cap;g.at=now;}
    g.cap=cap;
    const age=now-g.at,hold=t.meterGrowHoldMs,run=Math.max(1,t.meterGrowMs),glowMs=Math.max(1,t.meterGrowGlowMs);
    if(age>hold+run+glowMs)return{span:1,from:1,glow:0,active:false};
    const k=clamp((age-hold)/run),ease=1-Math.pow(1-k,3);
    return{span:g.from+(1-g.from)*ease,from:g.from,glow:age<=hold+run?1:1-(age-hold-run)/glowMs,active:true};
  }
  /**
   * Pop on use (owner, 19 December 2026: "make the meters scale 25% when it's interacted, then lerp to
   * 100% then fade out"): a fresh use (a hit, firing, a dash or boost) after a quiet spell scales that
   * group up by render.meterPopScale, easing back over meterPopMs. Use that keeps going does not re-pop
   * until it has paused for meterPopQuietMs. prev: last frame's value, used: when it was last used.
   */
  private pop={hull:{prev:NaN,used:-1e9,at:-1e9},heat:{prev:NaN,used:-1e9,at:-1e9},dash:{prev:NaN,used:-1e9,at:-1e9}};
  private popScale(group:'hull'|'heat'|'dash',value:number,usedNow:boolean,now:number):number{
    const q=this.pop[group],t=clientTune.render;
    // value falls as the meter is used (shield and hull, cool guns, dash meter).
    const used=usedNow||(Number.isFinite(q.prev)&&value<q.prev-1e-4);
    q.prev=value;
    if(used){if(now-q.used>=t.meterPopQuietMs)q.at=now;q.used=now;}
    const k=clamp((now-q.at)/Math.max(1,t.meterPopMs)),ease=1-Math.pow(1-k,3);
    return 1+t.meterPopScale*(1-ease);
  }
  private meterAlpha(group:'hull'|'heat'|'dash',busy:boolean,now:number):number{
    if(busy)this.busyAt[group]=now;
    const t=clientTune.render,idle=now-this.busyAt[group]-t.hudMeterHoldMs;
    return idle<=0?1:Math.max(0,1-idle/Math.max(1,t.hudMeterFadeMs));
  }
  constructor(scene: Phaser.Scene){
    this.icons=Array.from({length:2},()=>scene.add.image(0,0,'__WHITE').setDepth(953).setVisible(false));
    this.labels=Array.from({length:4},()=>text(scene,0,0,'',11).setDepth(953).setVisible(false));
  }
  draw(g:Phaser.GameObjects.Graphics,p:ShipState|null,w:number,h:number,touch:boolean,now:number,anchor?:CombatHudAnchor,hold:'salvage'|'fuel'|'none'='salvage',runSeconds=0):void{
    this.labels.forEach(t=>t.setVisible(false));this.icons.forEach(i=>i.setVisible(false));if(!p)return;
    const label=(i:number,x:number,y:number,s:string,c=UI.uiText,size=10,origin=.5)=>{
      this.labels[i].setVisible(true).setPosition(x,y).setOrigin(origin,0).setFontSize(size).setText(s).setColor(css(c)).setStroke('#071321',3);
    };
    if(anchor?.visible){
      const {x,y,radius:r}=anchor,k=touch?1:1.1,kk=k,gap=.24;
      const shield=clamp(p.shield/Math.max(1,maxShield(p,TUNE))),hull=clamp(p.hp/Math.max(1,hullCapacity(p,TUNE)));
      // Owner, 16 November 2026: hull below 50% flashes red.
      const down=p.shield<=.001,critical=hull<=.5,flash=critical&&Math.sin(now/140)>0;
      // Group fade, set before each instrument is drawn.
      let fade=1;
      // One notch per real shot (owner, 19 December 2026): the magazine and shots left follow the heat rules.
      const shots=magazine(p,TUNE),left=shotsLeft(p,TUNE);
      const shieldGrow=this.growth('shield',maxShield(p,TUNE),now),heatGrow=this.growth('heat',shots,now);
      const busyHull=p.shield<maxShield(p,TUNE)-.01||p.hp<hullCapacity(p,TUNE)-.01||p.shieldCd>0||shieldGrow.active;
      const busyHeat=p.heat>.005||p.overheated||heatGrow.active;
      const busyDash=p.dashCharge>0||p.dashTime>0||p.dashCd>0;
      const fades={hull:this.meterAlpha('hull',busyHull,now),heat:this.meterAlpha('heat',busyHeat,now),dash:this.meterAlpha('dash',busyDash,now)};
      const dashValue=p.dashCharge>0||p.dashTime>0?0:dashMeter(p,TUNE);
      const pops={hull:this.popScale('hull',p.shield+p.hp,false,now),heat:this.popScale('heat',-p.heat,p.overheated,now),dash:this.popScale('dash',dashValue,p.dashCharge>0,now)};
      // Group scale about the ship (see popScale), set with fade before each instrument is drawn.
      let sc=1;
      const arc=(radius:number,start:number,end:number,width:number,colour:number,alpha=1)=>{
        if(end-start<=.001||fade<=.001)return;
        g.lineStyle(width*sc,colour,alpha*fade);g.beginPath();g.arc(x,y,radius*sc,start,end,false);g.strokePath();
      };
      // Light segmented arcs borrow the quiet instrument feel of the original GoldenEye HUD.
      // Each right-hand instrument has its own full semicircle, thinner than the shield/hull.
      // grow: the meter's capacity growth (see growth()): only span of its length is drawn, and the part
      // past from glows. notchEvery: a notch per that much capacity (shield 10, guns one per shot).
      const meter=(radius:number,start:number,end:number,value:number,colour:number,width:number,fromBottom=false,notchCapacity=0,grow?:{span:number;from:number;glow:number},notchEvery=10)=>{
        const L=end-start,span=grow?.span??1,from=grow?.from??1;
        const lo=fromBottom?end-L*span:start,hi=fromBottom?end:start+L*span;
        const f=clamp(value)*span,a=fromBottom?end-L*f:start,b=fromBottom?end:start+L*f;
        arc(radius,lo,hi,width+2*k,0x071321,classicCombatHud ? .4 : .82);
        arc(radius,lo,hi,width,0x7a929b,.2);
        arc(radius,a,b,width,colour,classicCombatHud ? .68 : .9);
        arc(radius-width*.3,a,b,.55*k,0xf3e5c9,.3);
        if(grow&&grow.glow>0&&span>from){
          // The newly gained part: bright, with a soft halo, until the growth settles.
          const g0=fromBottom?end-L*span:start+L*from,g1=fromBottom?end-L*from:start+L*span;
          arc(radius,g0,g1,width+3*k,0xfff1c4,.28*grow.glow);
          arc(radius,g0,g1,width,0xfff6dc,.85*grow.glow);
        }
        for(let capacity=notchEvery;capacity<=notchCapacity+1e-6&&fade>.001;capacity+=notchEvery){
          const share=capacity/notchCapacity*span,angle=fromBottom?end-L*share:start+L*share,c=Math.cos(angle),sn=Math.sin(angle),r0=(radius-width*.65)*sc,r1=(radius+width*.65)*sc;
          g.lineStyle(.85*k*sc,0x081522,.58*fade);g.lineBetween(x+c*r0,y+sn*r0,x+c*r1,y+sn*r1);
        }
      };
      // Shield keeps its base socket. Dash/weapon symbols sit directly at their staggered arc tips.
      const baseSymbol=(radius:number,a:number,colour:number,kind:'shield'|'weapon'|'dash')=>{
        if(fade<=.001)return;
        const f=fade,cx=x+Math.cos(a)*radius*sc,cy=y+Math.sin(a)*radius*sc,k=kk*sc;
        if(kind==='shield'){g.fillStyle(0x0c1b29,.55*f);g.fillPoints([{x:cx-3.8*k,y:cy-4*k},{x:cx+3.8*k,y:cy-4*k},{x:cx+3.2*k,y:cy+3*k},{x:cx,y:cy+4*k},{x:cx-3.2*k,y:cy+3*k}],true);
        g.lineStyle(.7*k,colour,.5*f);g.lineBetween(cx-3.8*k,cy-3.5*k,cx+3.8*k,cy-3.5*k);}
        if(kind==='shield'){
          g.fillStyle(colour,.8*f);g.fillPoints([{x:cx-2*k,y:cy-2.5*k},{x:cx+2*k,y:cy-2.5*k},{x:cx+1.5*k,y:cy+.5*k},{x:cx,y:cy+2.5*k},{x:cx-1.5*k,y:cy+.5*k}],true);
          if(down){g.lineStyle(.8*k,0x0c1b29,.9*f);g.lineBetween(cx-2*k,cy+2*k,cx+2*k,cy-2*k);}
        }else if(kind==='weapon'){
          g.fillStyle(colour,.8*f);for(const dx of [-1.5,1.5]){g.fillRect(cx+(dx-.55)*k,cy-1.5*k,1.1*k,3.5*k);g.fillTriangle(cx+(dx-.55)*k,cy-1.5*k,cx+(dx+.55)*k,cy-1.5*k,cx+dx*k,cy-2.8*k);}
        }else{
          g.lineStyle(.9*k,colour,.85*f);for(const dx of [-1.5,1.5]){g.beginPath();g.moveTo(cx+(dx-1)*k,cy-2*k);g.lineTo(cx+(dx+1)*k,cy);g.lineTo(cx+(dx-1)*k,cy+2*k);g.strokePath();}
        }
      };
      const leftBase=Math.PI/2+gap,leftStart=leftBase+.15,leftEnd=Math.PI*1.5-gap;
      const shieldColour=down?(critical?(flash?0xff4a3d:0xf17d68):0xf2bc6c):0x61d7ed;
      fade=fades.hull;sc=pops.hull;
      const shieldCap=down?hullCapacity(p,TUNE):maxShield(p,TUNE);
      // Capital shields and hulls are big: a notch per 25 there, per 10 on fighters.
      meter(r,leftStart,leftEnd,down?hull:shield,shieldColour,4.5*k,false,shieldCap,down?undefined:shieldGrow,shieldCap>150?25:10);
      const hullColour=critical?(flash?0xff4a3d:0xf17d68):0xf2bc6c;
      meter(r-4.8*k,leftStart,leftEnd,hull,hullColour,1.15*k);
      baseSymbol(r,leftBase+.07,shieldColour,'shield');
      if(down && p.shieldCd>0){
        const recovery=clamp(1-p.shieldCd/TUNE.ship.shieldRegenDelaySeconds);
        arc(r-8*k,leftStart,leftEnd,1.1*k,0x173d4e,.45);
        arc(r-8*k,leftStart,leftStart+(leftEnd-leftStart)*recovery,1.1*k,0x82deeb,.45+.15*Math.sin(now/230));
      }
      const rightStart=-Math.PI/2+gap,rightBase=Math.PI/2-gap,rightEnd=rightBase-.15;
      const dashRadius=r,weaponRadius=r+2.3*k,weaponEnd=rightEnd-.24;
      const weaponColour=p.overheated?0xf18d73:classicCombatHud?0xf2bc6c:0xe3e9ef;
      fade=fades.heat;sc=pops.heat;
      meter(weaponRadius,rightStart,weaponEnd,p.overheated?1-clamp(p.heat):left/Math.max(1,shots),weaponColour,2.3*k,true,shots<=48?shots:0,heatGrow,1);
      baseSymbol(weaponRadius,weaponEnd+.08,weaponColour,'weapon');
      const charging=p.dashCharge>0,active=p.dashTime>0;
      const dash=charging?1-p.dashCharge/TUNE.ship.dashChargeSeconds:active?1:dashMeter(p,TUNE);
      // Dash meter (owner, 19 December 2026): boost drains it and a dash needs ship.dashMeterCost of it;
      // below that the arc is dim, and a bright notch marks the threshold.
      const cost=TUNE.ship.dashMeterCost,ready=charging||active||canDash(p,TUNE);
      const dashColour=charging?0xffdfaa:active?0xedfff2:ready?0x83d6cf:0x4d7f86;
      fade=fades.dash;sc=pops.dash;
      meter(dashRadius,rightStart,rightEnd,dash,dashColour,2.3*k,true);
      if(cost>0&&cost<1&&fade>.001){
        const angle=rightEnd-(rightEnd-rightStart)*cost,c=Math.cos(angle),sn=Math.sin(angle),w=2.3*k,R=dashRadius*sc,W=w*sc;
        g.lineStyle(2.4*k*sc,0x071321,.9*fade);g.lineBetween(x+c*(R-W*1.3),y+sn*(R-W*1.3),x+c*(R+W*1.3),y+sn*(R+W*1.3));
        g.lineStyle(1.1*k*sc,ready?0xf2fff9:0xa9c4c6,fade);g.lineBetween(x+c*(R-W*1.1),y+sn*(R-W*1.1),x+c*(R+W*1.1),y+sn*(R+W*1.1));
      }
      baseSymbol(dashRadius,rightEnd+.08,dashColour,'dash');
      fade=fades.heat;sc=pops.heat;
      if(p.overheated){arc(weaponRadius+2*k,rightStart,weaponEnd,.8*k,0xffb183,.3+.2*Math.sin(now/180));}
      fade=fades.dash;sc=pops.dash;
      if(charging||active){arc(dashRadius-2*k,rightStart,rightEnd,.8*k,0xf0dfba,.25+.18*Math.sin(now/95));}

    }
    const icon=(slot:number,kind:PickupKind,x:number,y:number,height:number)=>{const i=this.icons[slot],key='combat-'+RESOURCE_ART[kind].asset;if(i.scene.textures.exists(key)){i.setTexture(key,'body').setPosition(x,y).setDisplaySize(height*i.frame.width/i.frame.height,height).setVisible(true);}else resourceGlyph(g,kind,x,y,height);};
    // One currency (owner, 19 November 2026): minerals carried, the hold, and the run level. They bank
    // on warp-out from ordinary planets; clan home planets bank nothing (members still carry fuel).
    const home=hold==='fuel',cap=walletCap(p,TUNE)-TUNE.ship.maxHp,carried=mineralBalance(p,TUNE),full=carried>=cap-.5;
    const lv=levelsEarned(p.xp,TUNE),need=xpForLevel(lv+1,TUNE),from=xpForLevel(lv,TUNE),xp=Math.floor(p.xp-from),step=Math.round(need-from);
    // XP bar (owner, 10 December 2026): grows smoothly as XP arrives, flashes its new part, and on a
    // level-up fills to the end before starting the next level from empty.
    const target=clamp((p.xp-from)/Math.max(1,need-from)),dt=Math.min(.1,Math.max(0,(now-this.xpLastNow)/1000));this.xpLastNow=now;
    if(this.xpShown<0||this.xpLevel<0||lv<this.xpLevel){this.xpShown=target;this.xpLevel=lv;}
    const goal=lv>this.xpLevel?1:target,before=this.xpShown;
    this.xpShown+=(goal-this.xpShown)*Math.min(1,dt*clientTune.render.xpBarEase);
    if(goal-before>.002)this.xpGainAt=now; // still filling toward new XP: keep the bright leading edge
    if(lv>this.xpLevel&&this.xpShown>.985){this.xpLevel=lv;this.xpShown=0;}
    const xpBar=(bx:number,by:number,bw:number,bh:number)=>{
      const gain=clamp(1-(now-this.xpGainAt)/450),f=clamp(this.xpShown);
      g.fillStyle(0x0b1016,.9).fillRect(bx,by,bw,bh);
      g.fillStyle(0xafbdc7,.95).fillRect(bx,by,bw*f,bh);
      if(gain>0)g.fillStyle(0xfff1c8,gain*.85).fillRect(bx+bw*Math.max(0,f-.12),by,bw*Math.min(f,.12),bh);
      if(lv>this.xpLevel)g.fillStyle(0xffffff,.35+.35*Math.sin(now/60)).fillRect(bx,by,bw*f,bh);
    };
    if(!classicCombatHud && hold==='none'){
      const width=touch?110:148,level=touch?34:44;
      g.fillStyle(0x141a21,.94).fillRect(12,12,width,26);
      g.lineStyle(1,0x56616c,.9).strokeRect(12,12,width,26);
      g.lineBetween(12+width-level,13,12+width-level,37);
      icon(0,'mineral',25,25,15);
      label(0,36,18,(touch?'':'MIN ')+Math.floor(carried),full?0xffb394:UI.uiText,touch?10:12,0);
      label(1,12+width-level/2,18,'Lv '+lv,UI.uiText,touch?10:12);
      xpBar(13,34.5,width-2,3);
      return;
    }
    const showDetail=home||hold!=='none'&&runSeconds>=TUNE.salvage.haulBonusStartSeconds;
    panel(g,12,12,196,showDetail?41:29,UI.uiBorder);
    icon(0,'mineral',25,24,18);
    label(0,40,16,`MIN ${Math.floor(carried)}/${cap}`,full?0xffb394:UI.uiText,touch?13:14,0);
    label(1,198,18,`Lv.${lv} ${Math.max(0,xp)}/${step}`,UI.uiText,10,1);
    xpBar(15,showDetail?46:36,190,3);
    if(home){
      icon(1,'fuel',25,40,13);
      label(2,38,34,`FUEL ${Math.floor(p.fuel)} · HOME: MINERALS DON'T BANK`,0xffc9a3,9,0);
    }else if(showDetail){
      label(2,40,34,haulLine(runSeconds),0xc5d2dc,9,0);
    }
    if(full&&hold!=='none'){
      // Say what actually helps (Codex playtest, 12 December 2026): a waiting card adds hold room; a
      // locked warp says when it opens; only then is warping the answer.
      const room=walletCap({picks:p.picks+1},TUNE)-walletCap(p,TUNE),waiting=pendingPicks(p,TUNE)>0,lock=Math.ceil(p.lockdown??0);
      const next=waiting&&room>0?`PICK A CARD: +${Math.round(room)} ROOM`:home?'':lock>0?`WARP OPENS IN ${Math.floor(lock/60)}:${String(lock%60).padStart(2,'0')}`:'WARP TO BANK';
      label(3,22,57,next?`HOLD FULL · ${next}`:'HOLD FULL',0xffbd91,10,0);
    }
  }
}

/** Haul bonus and time until it rises again. The cargo total is shown above. */
function haulLine(seconds:number):string{
  const bonus=haulBonus(seconds,TUNE),next=haulBonusNext(seconds,TUNE),started=seconds>=TUNE.salvage.haulBonusStartSeconds;
  const clock=(s:number)=>`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;
  return `${bonus>0?`HAUL BONUS +${Math.round(bonus*100)}%`:'BANKS ON WARP'}${started&&next>0?` · +${Math.round(TUNE.salvage.haulBonusPerMinute*100)}% IN ${clock(next)}`:''}`;
}
