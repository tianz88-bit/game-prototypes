import type Phaser from 'phaser';
import { buildShadowFor, partKey, shadowKey } from './shipArt';
import { SHIP_PROFILES, type ShipProfile } from './shipProfiles';

// The same eleven mounts as Sparrow. Only the silhouettes, proportions and finishes differ.
// Bake the two kits once per texture manager so the normal mesh and crash paths own every part.
export function veyrProfile(scene: Phaser.Scene, prime: boolean): ShipProfile {
  const base = SHIP_PROFILES[3];
  const shipId = prime ? 'veyr-prime' : 'veyr';
  const calibration = structuredClone(base.calibration);
  const widths: Record<string, number> = {wing:164, chassis:198, armour:173, 'cockpit-base':130, 'cockpit-canopy':98, gun:54};
  for (const m of base.modules) {
    if (widths[m.asset]) calibration.modules[m.id].width = widths[m.asset];
  }
  const profile = {...base, shipId, calibration};
  if (scene.textures.exists(shadowKey(shipId))) return profile;
  const ink='#180f39', low=prime?'#922b37':'#4b217c', mid=prime?'#ff672a':'#a442d5';
  const high=prime?'#ffbc36':'#ee87ff', edge=prime?'#fff6a2':'#ffdcff', glow=prime?'#fff573':'#c5ff55';
  for (const asset of profile.assets) {
    const canvas=document.createElement('canvas');
    canvas.width=128;
    canvas.height=asset==='wing'?256:asset==='gun'?184:asset.startsWith('booster')?156:128;
    const c=canvas.getContext('2d')!;
    c.scale(1.28,canvas.height/100);
    const draw=(fill:string,path:string,outline=false)=>{
      const p=new Path2D(path);
      if(outline){c.strokeStyle=ink;c.lineWidth=8;c.lineJoin='round';c.stroke(p);}
      c.fillStyle=fill;c.fill(p);
    };
    if(asset==='wing'){
      draw(low,'M9 3 Q-3 61 37 78 L95 97 L82 43 L36 54 Z',true);
      draw(mid,'M9 3 L35 56 L70 67 L89 90 L34 71 Q6 54 9 3');
      draw(high,'M9 3 Q14 46 36 62 L86 88 L28 68 Q3 48 9 3');
      draw(edge,'M9 3 Q11 38 26 62 Q6 49 9 3');
      draw(glow,'M28 47 L39 55 L67 52 L37 61 Z');
      if(prime) draw(high,'M12 55 L5 86 L31 72 Z',true);
    } else if(asset==='chassis'||asset==='armour'){
      draw(low,'M50 4 Q116 49 82 75 L50 96 L18 75 Q-16 49 50 4',true);
      draw(mid,'M50 5 Q-8 57 50 83 Q108 57 50 5');
      draw(high,'M50 6 Q9 23 10 56 L27 42 L50 19 L77 45 L90 56 Q91 24 50 6');
      draw(edge,'M47 9 L18 42 L21 28 Z');
      draw(ink,'M20 58 L50 76 L80 58 L50 87 Z');
    } else if(asset==='cockpit-base'||asset==='cockpit-canopy'){
      draw(asset==='cockpit-base'?low:glow,'M50 6 C107 7 107 89 50 96 C-7 89 -7 7 50 6',true);
      draw(ink,'M50 8 Q73 44 50 86 Q27 44 50 8');
      draw('#ffffff','M19 39 Q20 20 41 18 L31 39 Z');
    } else {
      draw(low,'M50 4 L91 31 L79 85 L50 96 L21 85 L9 31 Z',true);
      draw(mid,'M50 5 L87 32 L50 73 L13 32 Z');
      draw(high,'M50 6 L14 33 L32 63 L31 35 Z');
      draw(asset==='booster-core'?edge:glow,'M50 9 L69 32 L50 57 L31 32 Z');
    }
    scene.textures.addCanvas(partKey(asset,shipId),canvas);
  }
  buildShadowFor(scene,profile);
  return profile;
}
