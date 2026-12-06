import rewardHeart from '../../art/reward-heart.svg?raw';
import sets from '../../art-sets.json';
import type Phaser from 'phaser';
import {registerEyes} from './expressions';
import {registerSignalArt} from './signalArt';
import {registerTunnelLayers} from './tunnelArt';

export const BODY_BOXES = [[40,34,310,160],[432,34,289,161],[807,34,298,160],[1170,39,338,154],[40,245,307,157],[432,246,290,157],[807,246,303,157],[1170,252,340,150],[122,449,139,257],[506,449,140,257],[890,449,140,257],[1274,447,139,257],[121,738,140,255],[505,738,141,254],[890,738,141,255],[1274,738,141,255]];
export const FOOD_BOXES = [[31,109,390,282],[513,120,318,243],[956,120,317,242],[1401,120,317,246],[111,555,223,241],[550,539,234,258],[952,529,343,267]];
export const PROP_BOXES = [[132,46,278,288],[602,35,338,295],[1159,44,232,283],[163,366,221,299],[549,423,441,205],[1135,429,268,191],[1182,693,176,300]];
export const TUNNEL_BOXES = [[204,46,414,508],[915,46,416,508],[60,637,644,326],[829,637,648,326]];


/** Art the title screen draws (owner, 6 December 2026: show the title before the board art has loaded). */
export const TITLE_ART = new Set(['title_name', 'title_express', 'title_salmon', 'title_honk', 'title_mint', 'noren', 'sushi_decor', 'customer_0', 'customer_1', 'customer_2', 'customer_3']);

function artOff(): boolean { return new URLSearchParams(location.search).get('art') === '0'; }

/** Queues the art files from the cached manifest whose key passes `want`. */
function queueArt(scene: Phaser.Scene, want: (key: string) => boolean): void {
  const manifest=scene.cache.json.get('dd_manifest') as {path:string;hash?:string}[]|undefined;
  if(!Array.isArray(manifest))return;
  const catalog:Record<string,Record<string,string>>=sets.sets;
  const requested=new URLSearchParams(location.search).get('artSet')??sets.defaultSet;
  const files=new Map(manifest.map(entry=>[entry.path,entry]));
  let set=Object.prototype.hasOwnProperty.call(catalog,requested)?requested:sets.defaultSet;
  if(set==='long-deck'&&!Object.values(catalog[set]).every(path=>files.has(path)))set='classic';
  const active=catalog[set];
  scene.registry.set('dd_art_set',set);
  // optional: loaded when the zip has them (new art in progress); the release check only requires shared and sets.
  for(const [key,path] of Object.entries({...sets.optional,...sets.shared,...active})){
    const entry=files.get(path);
    if(entry&&want(key)&&!scene.textures.exists(key))scene.load.image(key,'assets/'+path+(entry.hash?'?v='+encodeURIComponent(entry.hash):''));
  }
}

/**
 * Optional manifest/loose-art loader. Missing art never prevents starting a game.
 * titleOnly: load just the title art now; loadRestOfArt() fetches the rest later.
 */
export function preloadArt(scene: Phaser.Scene, titleOnly = false): void {
  if (!scene.textures.exists('reward_heart')) scene.load.svg('reward_heart', 'data:image/svg+xml;base64,' + btoa(rewardHeart));
  if(artOff())return;
  if (!titleOnly && !scene.textures.exists('stage_clear_stamp')) scene.load.image('stage_clear_stamp', new URL('../../art/stage-clear.webp', import.meta.url).href);
  scene.load.once('filecomplete-json-dd_manifest',()=>queueArt(scene,key=>!titleOnly||TITLE_ART.has(key)));
  scene.load.json('dd_manifest','assets/manifest.json');
}

/** Loads the art preloadArt(scene, true) left out, then calls `done` (also when a file fails or nothing is left). */
export function loadRestOfArt(scene: Phaser.Scene, done: () => void): void {
  if(!artOff()){
    if (!scene.textures.exists('stage_clear_stamp')) scene.load.image('stage_clear_stamp', new URL('../../art/stage-clear.webp', import.meta.url).href);
    queueArt(scene,()=>true);
  }
  scene.load.once('complete',done);
  scene.load.start();
}

export function hasArt(scene: Phaser.Scene,key: string): boolean {return scene.textures.exists(key);}
export function isLongDeckArt(scene: Phaser.Scene): boolean {
  return scene.registry.get('dd_art_set')==='long-deck'&&hasArt(scene,'dd_family');
}
function frames(scene: Phaser.Scene,key:string,boxes:number[][]): void {
  if(!hasArt(scene,key))return;
  const texture=scene.textures.get(key);
  boxes.forEach(([x,y,w,h],i)=>{if(!texture.has(String(i)))texture.add(String(i),0,x,y,w,h);});
}

/** Shared atlases; peach-only livery replacement keeps teal paint and glass consistent. */
export function registerArt(scene: Phaser.Scene): void {
  registerEyes(scene);
  // Codex counter-art pack (30 November 2026): sheets cut into numbered frames.
  frames(scene,'confetti_sushi',Array.from({length:6},(_,i)=>[i*64,0,64,64]));
  frames(scene,'sushi_decor',Array.from({length:8},(_,i)=>[i*128,0,128,128]));
  // customer_reactions: frames 0-3 happy, 4-7 concerned, in customer order (Kuma, Neko, Panda, Usagi).
  frames(scene,'customer_reactions',Array.from({length:8},(_,i)=>[(i%4)*128,Math.floor(i/4)*128,128,128]));
  frames(scene,'dd_counter',[[0,0,256,256],[256,0,256,256],[0,256,256,256],[256,256,256,256]]);
  frames(scene,'dd_tableware',[[0,0,256,256],[256,0,256,256],[0,256,256,256],[256,256,256,256]]);
  for(const [key,boxes]of [['dd_family',BODY_BOXES],['dd_food',FOOD_BOXES],['dd_props',PROP_BOXES],['dd_tunnels',TUNNEL_BOXES]] as const)frames(scene,key,boxes);
  registerTunnelLayers(scene);
  if(!hasArt(scene,'dd_family'))return;
  const source=scene.textures.get('dd_family').getSourceImage() as HTMLImageElement;
  registerSignalArt(scene,source);
  // Bake an alpha-threshold silhouette once; no per-car postprocessing.
  if(!hasArt(scene,'dd_outline')){
    const atlas=scene.textures.createCanvas('dd_outline',source.width,source.height)!;
    for(const [i,[x,y,w,h]] of BODY_BOXES.entries()){
      const mask=document.createElement('canvas');mask.width=w+16;mask.height=h+16;
      const ctx=mask.getContext('2d')!;ctx.drawImage(source,x,y,w,h,8,8,w,h);
      const pixels=ctx.getImageData(0,0,w+16,h+16);
      for(let n=0;n<pixels.data.length;n+=4){pixels.data[n]=100;pixels.data[n+1]=64;pixels.data[n+2]=88;pixels.data[n+3]=pixels.data[n+3]>160?255:0;}
      ctx.putImageData(pixels,0,0);
      for(let a=0;a<16;a++){const angle=a*Math.PI/8;atlas.context.drawImage(mask,x-8+Math.cos(angle)*4,y-8+Math.sin(angle)*4);}
      atlas.add(String(i),0,x-8,y-8,w+16,h+16);
    }
    atlas.refresh();
  }

  // The two livery sheets hold five colours each, with sixteen registered car frames per colour.
  for (let colour = 0; colour < 10; colour++) {
    const key = 'dd_liveries_' + Math.floor(colour / 5);
    if (!hasArt(scene, key)) continue;
    const atlas = scene.textures.get(key);
    BODY_BOXES.forEach((box, cell) => {
      const frame = colour + '-' + cell;
      if (!atlas.has(frame)) atlas.add(frame, 0, 2 + cell % 8 * 176,
        2 + ((colour % 5) * 2 + Math.floor(cell / 8)) * 140,
        Math.ceil(box[2] / 2), Math.ceil(box[3] / 2));
    });
  }
}

export function bodyCell(vertical: boolean, headDir: number, count: number, index: number, separateTail = false): number {
  const offset = vertical ? 8 : 0;
  if (count === 1) return offset + (headDir < 0 ? 3 : 7);
  const headIndex = headDir < 0 ? 0 : count - 1;
  if (separateTail && index === count - 1 - headIndex) return offset + (headDir < 0 ? 4 : 2);
  return offset + (index === headIndex ? (headDir < 0 ? 0 : 6) : 1);
}
