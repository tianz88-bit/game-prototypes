import {flagship} from './flagships';
import type Phaser from 'phaser';
import { buildShadowFor, partKey, shadowKey } from './shipArt';
import { SHIP_PROFILES, type ShipProfile } from './shipProfiles';

// Shared mount names keep recoil, meshes and crash effects compatible. Hive and
// Sting each have their own stations and relief. Bake once per texture manager.
const kits=new WeakMap<Phaser.Textures.TextureManager,Map<string,ShipProfile>>();
export function veyrProfile(scene: Phaser.Scene, name: string): ShipProfile {
  const sting=name==='Veyr Sting';
  const hive=name==='Veyr Hive',lance=name==='Veyr Lance',sickle=name==='Veyr Sickle',prime=name==='Veyr Prime'||hive;
  const cache=kits.get(scene.textures)??new Map<string,ShipProfile>();
  kits.set(scene.textures,cache);
  const base = SHIP_PROFILES[3];
  const shipId = sting?'veyr-sting':hive?'vey-hive':lance?'vey-lance':sickle?'vey-sickle':prime ? 'veyr-prime' : 'veyr';
  if(cache.has(shipId))return cache.get(shipId)!;
  let profile:ShipProfile;
  if(hive||sting)profile=flagship(hive?'hive':'sting');
  else {
    const calibration=structuredClone(base.calibration);
    const widths:Record<string,number>={wing:164,chassis:198,armour:173,'cockpit-base':130,'cockpit-canopy':98,gun:54};
    const scale=lance?.84:1;
    const modules=base.modules.map(m=>{
      const cal=calibration.modules[m.id];
      cal.width=(widths[m.asset]??cal.width)*scale*(m.asset==='wing'?(sickle?1.4:lance?.6:1):1);
      return {...m,x:m.x*scale,y:m.y*scale};
    });
    profile={...base,shipId,calibration,modules};
  }
  cache.set(shipId,profile);
  if (scene.textures.exists(shadowKey(shipId))) return profile;
  const ink='#180f39', low=sting?'#612145':prime?'#922b37':'#4b217c', mid=sting?'#ff4064':hive?'#c03364':lance?'#0088ab':sickle?'#8f44f5':prime?'#ff672a':'#a442d5';
  const high=sting?'#ffb257':hive?'#ff8454':lance?'#56fff3':sickle?'#fa8cff':prime?'#ffbc36':'#ee87ff', edge=prime?'#fff6a2':'#ffdcff', glow=hive||sting?'#4cfff6':sickle?'#ffbb54':prime?'#fff573':'#c5ff55';
  for (const asset of profile.assets) {
    const canvas=document.createElement('canvas');
    canvas.width=128;
    const ratios:Record<string,number>=hive?{wing:1.36,foil:1.38,abdomen:1.18,hatch:1.44,horn:1.85,chassis:1.8,'cockpit-base':.76,'cockpit-canopy':.69}:sting?{wing:1.13,gun:3.52,chassis:2.64,armour:2.15,'cockpit-base':1.56,'cockpit-canopy':1.44}:{};
    canvas.height=ratios[asset]?Math.round(128*ratios[asset]):asset==='wing'?256:asset==='gun'?184:asset.startsWith('booster')?156:128;
    const c=canvas.getContext('2d')!;
    c.scale(1.28,canvas.height/100);
    const draw=(fill:string,path:string,outline=false)=>{
      const p=new Path2D(path);
      if(outline){c.strokeStyle=ink;c.lineWidth=8;c.lineJoin='round';c.stroke(p);}
      c.fillStyle=fill;c.fill(p);
    };
    if(hive&&asset==='abdomen'){
      // Overlapping tergites around the recessed brood deck.
      draw(ink,'M42 4H58L86 20L96 44L88 68L64 89L50 98L36 89L12 68L4 44L14 20Z',true);
      draw(low,'M43 5H57L86 23L93 48L74 77L50 95L26 77L7 48L14 23Z');
      const pair=(fn:()=>void)=>{fn();c.save();c.translate(100,0);c.scale(-1,1);fn();c.restore();};
      pair(()=>{
        draw(mid,'M6 41L17 20L45 6L35 31L22 52Z',true);
        draw(high,'M7 39L17 21L42 8L24 25L16 42Z');
        draw('#ffbd32','M5 39L34 50V61L6 49Z',true);
        draw(ink,'M9 51L35 61L38 72L12 61Z');
        draw('#ffad18','M13 61L40 72L50 81L24 75Z');
        draw(edge,'M16 62L29 68L21 68Z');
        draw(glow,'M12 32L20 23L17 33Z');
      });
      draw(ink,'M35 81L50 87L65 81L50 98Z');
      draw(high,'M44 87L50 89L56 87L50 96Z');
    }else if(hive&&asset==='hatch'){
      draw(low,'M10 18L31 5H69L90 18V64L50 92L10 64Z',true);
      draw(ink,'M19 22L34 10H66L81 22V59L50 81L19 59Z');
      for(const side of [0,1]){
        c.save();if(side){c.translate(100,0);c.scale(-1,1);}
        draw(high,'M11 19L30 6L37 9L20 22V55L12 61Z');
        for(const y of [26,35,44,53]){c.fillStyle=glow;c.fillRect(23,y,6,4);}
        draw(mid,'M10 63L23 60L50 81V89Z');
        c.restore();
      }
      for(const y of [22,41]){c.save();c.translate(0,y);
        draw(glow,'M32 0L50 10L68 0L62 17L50 14L38 17Z');c.restore();}
    }else if(hive&&asset==='horn'){
      draw(low,'M12 13L26 5L50 43L92 63L70 94L31 66Z',true);
      draw('#ffb32d','M16 15L26 6L45 44L80 62L55 66L31 52Z');
      draw(edge,'M17 15L26 6L32 23L23 30Z');
      draw(ink,'M33 57L74 70L61 82Z');
    }else if(hive&&asset==='foil'){
      draw(ink,'M5 65L28 46L89 19L96 42L41 73L11 80Z',true);
      draw('#265c8c','M10 66L84 25L90 41L41 71L11 76Z');
      draw('#88f8ff','M13 66L59 42L40 63L13 73Z');
      draw(mid,'M8 62L80 22L93 24L40 54Z');
      draw(high,'M10 61L69 27L53 41Z');
    }else if(hive&&asset==='wing'){
      draw(ink,'M6 12L18 5L44 19L94 61L88 78L64 75L19 48Z',true);
      draw('#24547d','M6 12L18 5L42 21L82 62L61 68L19 45Z');
      draw('#70dfec','M11 15L36 28L65 56L25 42Z');
      draw('#d7ffff','M11 15L35 29L19 25Z');
      draw(ink,'M23 17L28 39L39 26L32 45L56 49L68 60L25 44Z');
      draw(mid,'M10 12L18 6L42 19L94 60L87 67L34 24Z',true);
      draw(high,'M14 10L18 6L43 20L76 48L32 19Z');
      draw('#ffb731','M62 37L72 45L64 52L55 45Z');
    }else if(sting&&asset==='wing'){
      draw(low,'M5 90L25 54L90 7L95 51L74 60L48 63L26 83Z',true);
      draw(mid,'M5 90L25 54L91 7L84 37L39 56Z');
      draw(high,'M6 88L26 53L91 7L35 54Z');
      draw(edge,'M9 85L25 56L35 53Z');
      draw(glow,'M42 53L81 36L71 48Z');
    }else if(sting&&asset==='gun'){
      draw(low,'M50 3L91 80L69 97H31L9 80Z',true);
      draw(mid,'M50 3L86 77L51 63L15 78Z');
      draw(high,'M50 3L48 60L22 68Z');
      draw(edge,'M50 3L59 25H40Z');
      draw(glow,'M50 33L63 66L50 74L37 66Z');
    }else if(hive&&asset==='cockpit-canopy'){
      draw(ink,'M5 33L28 6H72L95 33L83 75L50 91L17 75Z',true);
      for(const side of [0,1]){
        c.save();if(side){c.translate(100,0);c.scale(-1,1);}
        draw('#007caa','M8 31L24 16L46 50L39 78L16 68Z');
        draw(glow,'M8 31L24 16L45 52L22 57Z');
        draw('#ffffff','M13 31L23 21L26 29L18 41Z');c.restore();
      }
      draw('#ffc136','M32 7H68L50 38Z');
    }else if((hive||sting)&&asset==='chassis'){
      draw('#222146','M9 39L39 9H61L91 39V76L62 90H38L9 76Z',true);
      draw(low,'M8 47L47 27L92 47V65L55 85L8 65Z',true);
    }else if(hive&&asset==='armour'){
      draw(low,'M10 30L32 8H68L90 30L96 65L64 91H36L4 65Z',true);
      draw(mid,'M8 36L34 13H66L92 36L75 64L50 79L25 64Z');
      draw(ink,'M24 46L50 63L76 46L69 74L50 88L31 74Z');
      draw('#ffb329','M26 47L50 61L74 47L71 56L50 69L29 56Z');
      draw(glow,'M38 68L50 74L62 68L50 81Z');
      for(const side of [0,1]){
        c.save();if(side){c.translate(100,0);c.scale(-1,1);}
        draw(high,'M6 39L18 31L22 55L12 63Z');
        draw(ink,'M11 44L18 41L20 48L13 51Z');c.restore();
      }
    }else if(sting&&asset==='armour'){
      draw(mid,'M13 36L33 6H67L87 36L93 67L60 93H40L7 67Z',true);
      draw(low,'M10 56L50 74L90 56V69L59 92H41L10 69Z');
      draw(high,'M15 36L35 8H65L84 36L60 23H40Z');
      draw(edge,'M31 16L36 8H64L69 16Z');
      draw(ink,'M31 72L50 79L69 72L50 89Z');draw(glow,'M41 79L59 79L50 85Z');
    }else if((hive||sting)&&asset==='cockpit-base'){
      draw(low,'M6 36L31 6H69L94 36L82 76L50 95L18 76Z',true);
      draw(high,'M7 37L32 6H68L93 37L76 68H24Z');
      draw(ink,'M12 38L34 12H66L88 38L76 71L50 86L24 71Z');
    }else if(sting&&asset==='cockpit-canopy'){
      draw('#009aab','M6 37L29 6H71L94 37L81 76L50 93L19 76Z',true);
      draw(glow,'M7 37L30 7H70L93 37L76 60L24 60Z');
      draw(ink,'M50 8Q73 44 50 83Q27 44 50 8');
      draw('#fffbe2','M15 36L33 12H41L25 36Z');
    }else if((hive||sting)&&asset==='booster-core'){
      draw('#282349','M9 14H91L78 93H22Z',true);
      draw(low,'M12 57H88L83 75H17Z',true);draw(glow,'M26 83H74V94H26Z');
    }else if((hive||sting)&&asset==='booster-cowling'){
      draw(low,'M8 34L34 7H66L92 34L82 91H18Z',true);
      draw(mid,'M9 34L34 8H66L91 34L83 70H17Z');
      draw(high,'M9 36L34 8H66L90 36L64 23H36Z');
      draw(edge,'M10 42L30 35H70L90 42L88 53L70 46H30L12 53Z');
      draw(ink,'M28 59H72L64 81H36Z');draw(glow,'M35 64H65L59 71H41Z');
    }else if(asset==='wing'){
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
    } else if(asset==='gun'&&hive){
      // Recess the emitter into a forked collar and extend its heel into the hull.
      draw(ink,'M11 97 L16 52 L37 21 H63 L84 52 L89 97 L50 88 Z',true);
      draw(low,'M18 93 L25 51 L50 32 L75 51 L82 93 L50 81 Z');
      draw(high,'M18 83 L24 45 L36 43 L30 74 Z M82 83 L76 45 L64 43 L70 74 Z');
      draw(mid,'M50 4 L81 35 L50 63 L19 35 Z',true);
      draw(glow,'M50 8 L66 35 L50 49 L34 35 Z');
      draw(edge,'M50 8 L50 34 L40 29 Z');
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
