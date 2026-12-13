// The planet's surface, rim and atmosphere halo, drawn by one fragment shader on a full-screen quad.
// Port of the handoff's PlanetGround (environment-lab/planet-ground.mjs): the same textures, lighting,
// horizon tint, Soft Light rim and outer halo. The lab used a mesh to avoid per-pixel trig; here the
// inverse projection is done per pixel, which keeps it a single Phaser Shader object with no uploads
// per frame. Needs WebGL; Canvas uses a bounded CPU projection of the same tile.
import Phaser from 'phaser';
import { TUNE } from '../../sim/tune';
import { clientTune } from '../clientTune';
import type { PlanetFrame } from './planet';
import { projectOffset } from './planet';

export const GROUND_TILE = 'terrain-ground-tile';
export const SAND_CHANNEL = 'terrain-sand-channel';

export function queueTerrain(scene: Phaser.Scene): void {
  scene.load.svg(GROUND_TILE, 'assets/loose/ground-tile.svg', { width: 512, height: 512 });
  scene.load.svg(SAND_SOURCE, 'assets/loose/sand-channel.svg', { width: 1200, height: 900 });
}

const SAND_SOURCE = 'terrain-sand-channel-source';

/**
 * Call once after loading. WebGL 1 cannot sample a texture whose sides are not powers of two the way
 * this shader needs, so the 1200 x 900 sand art is resampled once to 1024 x 1024. The shader addresses
 * it in 0..1 coordinates, so the stretch does not change how it looks on the ground.
 */
export function prepareTerrain(scene: Phaser.Scene): void {
  if (!scene.textures.exists(SAND_SOURCE) || scene.textures.exists(SAND_CHANNEL)) return;
  const src = scene.textures.get(SAND_SOURCE).getSourceImage() as HTMLImageElement | HTMLCanvasElement;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, 1024, 1024);
  scene.textures.addCanvas(SAND_CHANNEL, canvas);
  scene.textures.remove(SAND_SOURCE);
}

// The base tile repeats every 500 world units and the sand channels on a (3,-1)/(1,4) lattice over the
// map width, so both repeat exactly across the wrapping map's seam. (The lab used 512 and a rotated
// 1200 x 900, which do not divide the map.)
const FRAGMENT = `
precision highp float;
uniform vec2 resolution;
uniform sampler2D iChannel0;
uniform sampler2D iChannel1;
uniform vec2 camera;
uniform float radiusPx;
uniform float worldRadius;
uniform float haloPx;
uniform float mapSize;
uniform vec3 sun;
uniform float flipY;
uniform vec3 tint;
uniform float clanSkin;
varying vec2 fragCoord;

vec3 softLight(vec3 b, vec3 l) {
  vec3 low = b - (1. - 2. * l) * b * (1. - b);
  vec3 high = b + (2. * l - 1.) * (sqrt(max(b, vec3(0.))) - b);
  return mix(low, high, step(vec3(.5), l));
}

// Periodic, stationary surface detail: no time term, extra texture fetches or draw objects.
// Integer cell counts divide the wrapping map, including negative camera coordinates.
float groundHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float groundNoise(vec2 p, float cells) {
  vec2 v = p / mapSize * cells;
  vec2 i = floor(v);
  vec2 f = fract(v);
  f = f * f * (3. - 2. * f);
  return mix(mix(groundHash(mod(i, cells)), groundHash(mod(i + vec2(1., 0.), cells)), f.x),
             mix(groundHash(mod(i + vec2(0., 1.), cells)), groundHash(mod(i + 1., cells)), f.x), f.y);
}

void main() {
  vec2 d = fragCoord - resolution * .5;
  d.y *= flipY;
  float r = length(d) / radiusPx;
  if (r >= 1.) {
    // Atmosphere halo outside the disc, brighter on the sunlit side.
    float t = (length(d) - radiusPx) / haloPx;
    if (t >= 1.) { gl_FragColor = vec4(0.); return; }
    float lit = .18 + .82 * smoothstep(-.35, .65, dot(normalize(d), sun.xy));
    float a = .28 * pow(1. - t, 2.) * lit;
    vec3 atmosphere = clanSkin > 2.5 ? vec3(.66,.57,.36) : clanSkin > .5 && clanSkin < 1.5 ? vec3(.94, .47, .35) : vec3(.37, .67, .90);
    gl_FragColor = vec4(atmosphere * a, a);
    return;
  }
  vec3 normal = vec3(d / radiusPx, sqrt(max(0., 1. - r * r)));
  float depth = normal.z;
  // Inverse of the projection: screen distance R sin(theta) back to ground distance R theta.
  float theta = asin(min(r, 1.));
  vec2 dir = r > 1e-5 ? d / (r * radiusPx) : vec2(0.);
  vec2 world = dir * worldRadius * theta + camera;
  vec3 colour = texture2D(iChannel0, fract(world / 500.)).rgb;
  vec2 sw = vec2(3. * world.x - world.y, world.x + 4. * world.y) / mapSize + vec2(0., .5);
  vec4 s = texture2D(iChannel1, fract(sw));
  colour = mix(colour, s.rgb, s.a * .66);
  // Broad mineral/dust patches remain quieter than collidable rocks and amber pickups.
  float dust = groundNoise(world, 48.);
  colour *= .91 + .18 * dust;
  colour = mix(colour, colour * vec3(1.10, .93, .97), smoothstep(.48, .82, dust) * .5);
  // One shallow depression per selected cell. The radius stays inside its cell, so no
  // neighbouring-cell search is needed and there are no clipped craters at tile seams.
  vec2 cell = floor(world / mapSize * 24.);
  vec2 id = mod(cell, 24.);
  float seed = groundHash(id);
  vec2 centre = vec2(.5) + (vec2(groundHash(id + 41.), groundHash(id + 73.)) - .5) * .22;
  vec2 pit = fract(world / mapSize * 24.) - centre;
  float size = mix(.15, .28, groundHash(id + 19.));
  float cr = length(pit) / size;
  float present = step(.58, seed) * (1. - s.a * .85);
  float bowl = (1. - smoothstep(.55, .94, cr)) * present;
  float lip = (smoothstep(.78, .94, cr) - smoothstep(.96, 1.12, cr)) * present;
  // Relief follows the same local sun as ships and their shadows, even after map wraps.
  vec2 slope = pit / max(length(pit), .001);
  float relief = dot(slope, sun.xy) * (lip - bowl * .35);
  colour *= 1. - bowl * .12 + lip * .08 + relief * .15;
  // The alpha feather of the existing sand art supplies a small bank at either edge.
  float bank = (smoothstep(.05, .20, s.a) - smoothstep(.25, .46, s.a));
  colour *= 1. - bank * .10;
  // Clan homes share the projection and relief, but have authored surface materials rather than
  // a whole-disc colour multiplication. Two periodic noise scales keep all map seams stationary.
  if (clanSkin > .5) {
    float terrainValue = dot(colour, vec3(.299, .587, .114));
    float continent = groundNoise(world, 16.);
    float mineral = dust; // reuse the existing fine noise; only one extra broad noise sample
    if (clanSkin < 1.5) {
      // Crimson: rust-red rock plates, peach dust channels and dark cooling seams.
      colour = mix(vec3(.25, .13, .19), vec3(.69, .36, .32), clamp(terrainValue * .8 + continent * .48, 0., 1.));
      colour = mix(colour, vec3(.71, .48, .36), s.a * .34);
      float seam = 1. - smoothstep(.012, .042, abs(mineral - .49));
      colour *= 1. - seam * .16 * (1. - s.a);
      colour += vec3(.12, .035, .018) * smoothstep(.70, .90, mineral) * .5;
    } else if (clanSkin < 2.5) {
      // Azure: slate-blue basins, pale glacial shelves and quiet turquoise mineral seams.
      colour = mix(vec3(.13, .23, .34), vec3(.43, .59, .66), clamp(terrainValue * .65 + continent * .6, 0., 1.));
      float frost = smoothstep(.48, .75, continent) * smoothstep(.34, .66, mineral);
      colour = mix(colour, vec3(.62, .73, .72), frost * .42);
      colour = mix(colour, vec3(.24, .44, .51), s.a * .48);
      float vein = 1. - smoothstep(.015, .04, abs(mineral - .54));
      colour += vec3(.025, .055, .06) * vein * .55;
    } else {
      // Warzone: scorched charcoal plates, ash/ochre channels and sparse cooling ember fissures.
      colour=mix(vec3(.115,.135,.17),vec3(.35,.32,.28),clamp(terrainValue*.55+continent*.55,0.,1.));
      colour=mix(colour,vec3(.48,.39,.24),s.a*.48);
      float fracture=1.-smoothstep(.006,.024,abs(mineral-.51));
      colour*=1.-bowl*.24-fracture*.28;
      colour+=vec3(.18,.065,.018)*fracture*smoothstep(.59,.82,continent);
      colour=mix(colour,vec3(.19,.20,.23),lip*.35);
    }
  } else colour *= tint;
  float facing = dot(normal, sun);
  float lighting = .20 + .84 * max(0., facing);
  vec3 night = vec3(.50, .62, .94);
  vec3 day = vec3(1.07, 1.01, .95);
  colour *= lighting * mix(night, day, smoothstep(-.16, .24, facing));
  float dusk = (smoothstep(-.22, -.02, facing) - smoothstep(.04, .28, facing));
  colour += vec3(.055, .018, .009) * dusk;
  colour = mix(vec3(.39, .35, .48) * lighting, colour, smoothstep(0., .17, depth));
  float rim = 1. - smoothstep(0., .48, depth);
  float lit = .28 + .72 * smoothstep(-.35, .65, dot(normal, sun));
  vec3 rimColour = clanSkin > 2.5 ? vec3(.72,.65,.43) : clanSkin > .5 && clanSkin < 1.5 ? vec3(.92, .57, .40) : vec3(.40, .72, .86);
  colour = mix(colour, softLight(colour, rimColour), rim * .72 * lit);
  // Soften the very edge so the limb is not a hard pixel stair.
  float edge = smoothstep(0., 1.5 / radiusPx, 1. - r);
  gl_FragColor = vec4(colour * edge, edge);
}
`;

export class PlanetGround {
  private shader: Phaser.GameObjects.Shader | null = null;
  private disc: Phaser.GameObjects.Graphics | null = null;
  private clanSkin = 0;
  private surface?: Phaser.GameObjects.Image;
  private texture?: Phaser.Textures.CanvasTexture;
  private tile?: Uint8ClampedArray;
  private pixels?: ImageData;
  private lastPaint = -Infinity;
  private static next = 0;

  /**
   * The existing Crimson/Azure tint signatures select their authored materials; [1,1,1] retains
   * the original surface. Custom non-clan tints still multiply the original ground.
   */
  constructor(
    private scene: Phaser.Scene,
    depth: number,
    private tint: [number, number, number] = [1, 1, 1],
    style?:'warzone',
  ) {
    this.clanSkin = style==='warzone'?3:tint[0]>1.1 ? 1 : tint[2]>1.1 ? 2 : 0;
    if (scene.game.renderer.type === Phaser.WEBGL && scene.textures.exists(GROUND_TILE) && scene.textures.exists(SAND_CHANNEL)) {
      const base = new Phaser.Display.BaseShader('planet-ground', FRAGMENT, undefined, {
        camera: { type: '2f', value: { x: 0, y: 0 } },
        radiusPx: { type: '1f', value: 100 },
        worldRadius: { type: '1f', value: clientTune.render.planetRadius },
        haloPx: { type: '1f', value: clientTune.render.haloWidth },
        mapSize: { type: '1f', value: TUNE.world.width },
        sun: { type: '3f', value: { x: 0, y: 0, z: 1 } },
        flipY: { type: '1f', value: 1 },
        tint: { type: '3f', value: { x: tint[0], y: tint[1], z: tint[2] } },
        clanSkin: { type: '1f', value: this.clanSkin },
      });
      this.shader = scene.add.shader(base, 0, 0, 16, 16, [GROUND_TILE, SAND_CHANNEL]).setOrigin(0).setDepth(depth);
    } else {
      if (scene.textures.exists(GROUND_TILE)) {
        const tile = document.createElement('canvas');
        tile.width = tile.height = 256;
        const ctx = tile.getContext('2d')!;
        ctx.drawImage(scene.textures.get(GROUND_TILE).getSourceImage() as HTMLImageElement,0,0,256,256);
        this.tile = ctx.getImageData(0,0,256,256).data;
        const key = 'planet-recovery-' + PlanetGround.next++;
        this.texture = scene.textures.createCanvas(key,1,1)!;
        this.surface = scene.add.image(0,0,key).setOrigin(0).setDepth(depth);
        this.surface.once('destroy',()=>{if(scene.textures.exists(key)) scene.textures.remove(key);});
      }
      this.disc = scene.add.graphics().setDepth(depth);
    }
  }

  /** Place a bounded globe preview without changing its surface projection. Flight remains at 0,0. */
  setPosition(x: number, y: number): void {
    this.shader?.setPosition(x, y);
    this.disc?.setPosition(x, y);
    this.surface?.setPosition(x,y);
  }

  destroy(): void {
    this.shader?.destroy();
    this.disc?.destroy();
    this.surface?.destroy();
  }

  // Invert the same spherical projection as the GPU path. Limit the raster cost
  // independently of screen DPR. World coordinates wrap every eight terrain tiles.
  private paintSurface(w:number,h:number,r:number,frame:PlanetFrame):void {
    const texture=this.texture!, tile=this.tile!, now=performance.now();
    const k=Math.min(1,360/w,220/h), width=Math.max(1,Math.round(w*k)),height=Math.max(1,Math.round(h*k));
    const ctx=texture.getContext();
    if(this.pixels?.width!==width || this.pixels.height!==height){
      texture.setSize(width,height);
      this.pixels=ctx.createImageData(width,height);
    }else if(now-this.lastPaint < (w<250?100:40))return;
    this.lastPaint=now;
    this.surface!.setDisplaySize(w,h);
    const out=this.pixels.data, sun=frame.sun, camera=frame.camera;
    const tint=[[1,1,1],[1.14,.68,.68],[.58,.95,1.25],[.66,.66,.65]][this.clanSkin];
    const units=clientTune.render.planetRadius;
    for(let j=0,i=0;j<height;j++){
      const y=((j+.5)/height-.5)*h/r;
      for(let l=0;l<width;l++,i+=4){
        const x=((l+.5)/width-.5)*w/r, d2=x*x+y*y;
        if(d2>=1){out[i+3]=0;continue;}
        const d=Math.sqrt(d2), z=Math.sqrt(1-d2), f=d>0?units*Math.asin(d)/d:units;
        const u=Math.floor((camera.x+x*f)*.512)&255, v=Math.floor((camera.y+y*f)*.512)&255;
        const idx=(v*256+u)*4, facing=x*sun.x+y*sun.y+z*sun.z;
        const light=.21+.84*Math.max(0,facing), rim=Math.max(0,1-z*3)*(.35+light);
        out[i]=tile[idx]*light*tint[0]+19*rim;
        out[i+1]=tile[idx+1]*light*tint[1]+46*rim;
        out[i+2]=tile[idx+2]*(light+.10)*tint[2]+68*rim;
        out[i+3]=255;
      }
    }
    ctx.putImageData(this.pixels,0,0);
    texture.refresh();
  }

  /** w, h: logical screen size. viewScale: screen pixels per world unit. */
  update(w: number, h: number, viewScale: number, frame: PlanetFrame): void {
    const radiusPx = clientTune.render.planetRadius * viewScale;
    if (this.shader) {
      const s = this.shader;
      if (s.width !== w || s.height !== h) s.setSize(w, h);
      s.setUniform('camera.value', frame.camera);
      s.setUniform('radiusPx.value', radiusPx);
      s.setUniform('worldRadius.value', clientTune.render.planetRadius);
      s.setUniform('haloPx.value', clientTune.render.haloWidth * viewScale);
      s.setUniform('sun.value', frame.sun);
      s.setUniform('flipY.value', FLIP_Y);
    } else if (this.disc) {
      const k = Math.round(0x88 * frame.brightness);
      this.disc.clear();
      const [r, gr, b] = this.tint;
      const base=this.clanSkin===3?[65,63,59]:this.clanSkin===1?[137,70,67]:this.clanSkin===2?[61,94,111]:null;
      const colour=base?((Math.round(base[0]*frame.brightness)<<16)|(Math.round(base[1]*frame.brightness)<<8)|Math.round(base[2]*frame.brightness)):
        ((Math.min(255,Math.round(k*r))<<16)|(Math.min(255,Math.round(0x65*frame.brightness*gr))<<8)|Math.min(255,Math.round(0x78*frame.brightness*b)));
      if(this.surface && radiusPx>0) this.paintSurface(w,h,radiusPx,frame);
      else this.disc.fillStyle(colour,1).fillCircle(w/2,h/2,radiusPx);
      if(this.clanSkin){
        const g=this.disc,crimson=this.clanSkin===1,cell=220;
        const cx=Math.floor(frame.camera.x/cell),cy=Math.floor(frame.camera.y/cell);
        for(let iy=-5;iy<=5;iy++)for(let ix=-5;ix<=5;ix++){
          const wx=(cx+ix)*cell,wy=(cy+iy)*cell,seed=Math.abs(Math.sin((cx+ix)*17.17+(cy+iy)*43.43));
          const p=projectOffset(wx-frame.camera.x,wy-frame.camera.y,clientTune.render.planetRadius);if(!p.visible||p.scale<.12)continue;
          const x=w/2+p.x*viewScale,y=h/2+p.y*viewScale,k=p.scale*viewScale,r=(26+seed*34)*k;
          if(Math.hypot(x-w/2,y-h/2)+r*1.4>radiusPx)continue;
          const war=this.clanSkin===3;
          g.fillStyle(war?0x20232b:crimson?0x4d2937:0x284758,.45);g.fillEllipse(x,y+r*.18,r*2,r*1.4);
          g.lineStyle(Math.max(.7,k*2),war?0xaf8c50:crimson?0xda8b67:0x8abcbf,.4*frame.brightness);g.beginPath();g.arc(x,y,r,-2.8,-.3);g.strokePath();
          if(seed>.55){g.fillStyle(war?0xb17c44:crimson?0xc27959:0xa2c2c1,.22);g.fillTriangle(x-r*.8,y+r*.4,x+r*.9,y+r*.1,x+r*.4,y+r*.65);}
        }
      }
    }
  }
}

/** Phaser's Shader quad passes fragCoord with y up; the planet maths uses y down the screen. */
const FLIP_Y = -1;
