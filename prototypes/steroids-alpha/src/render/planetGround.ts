// The planet's surface, rim and atmosphere halo, drawn by one fragment shader on a full-screen quad.
// Port of the handoff's PlanetGround (environment-lab/planet-ground.mjs): the same textures, lighting,
// horizon tint, Soft Light rim and outer halo. The lab used a mesh to avoid per-pixel trig; here the
// inverse projection is done per pixel, which keeps it a single Phaser Shader object with no uploads
// per frame. Needs WebGL; Canvas uses a bounded CPU projection of the same tile.
import Phaser from 'phaser';
import { TUNE } from '../../sim/tune';
import { clientTune } from '../clientTune';
import type { PlanetFrame } from './planet';
import { paintContinents } from './terrainArt';

export const GROUND_TILE = 'terrain-ground-tile';
export const SURFACE_MAP = 'terrain-world-relief';

export function queueTerrain(scene: Phaser.Scene): void {
  scene.load.svg(GROUND_TILE, 'assets/loose/ground-tile.svg', { width: 512, height: 512 });
}

// One map-wide relief texture, shared between flight and Warp map previews.
export function prepareTerrain(scene: Phaser.Scene): void {
  if (scene.textures.exists(SURFACE_MAP)) return;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  paintContinents(canvas.getContext('2d')!);
  scene.textures.addCanvas(SURFACE_MAP, canvas);
}

const rasterCache = new WeakMap<object, Uint8ClampedArray>();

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
  vec2 uv = world / mapSize;
  vec3 grain = texture2D(iChannel0, fract(vec2(7.*uv.x-2.*uv.y,2.*uv.x+7.*uv.y))).rgb;
  vec3 colour = texture2D(iChannel1, fract(uv)).rgb + (grain - vec3(.533,.396,.471))*.65;
  float sand = smoothstep(.07,.25,colour.r-colour.b);
  // Broad mineral/dust patches remain quieter than collidable rocks and amber pickups.
  float dust = groundNoise(world, 48.);
  colour *= .91 + .18 * dust;
  colour = mix(colour, colour * vec3(1.10, .93, .97), smoothstep(.48, .82, dust) * .5);
  float reliefValue = dot(colour,vec3(.299,.587,.114));
  // Clan homes share the projection and relief, but have authored surface materials rather than
  // a whole-disc colour multiplication. Two periodic noise scales keep all map seams stationary.
  if (clanSkin > .5) {
    float terrainValue = clamp((reliefValue-.44)*1.7+.44,0.,1.);
    float continent = groundNoise(world, 16.);
    float mineral = dust; // reuse the existing fine noise; only one extra broad noise sample
    if (clanSkin < 1.5) {
      // Crimson: rust-red rock plates, peach dust channels and dark cooling seams.
      colour = mix(vec3(.25, .13, .19), vec3(.69, .36, .32), clamp(terrainValue * .8 + continent * .48, 0., 1.));
      colour = mix(colour, vec3(.71, .48, .36), sand * .23);
      float seam = 1. - smoothstep(.012, .042, abs(mineral - .49));
      colour *= 1. - seam * .045 * (1. - sand);
      colour += vec3(.12, .035, .018) * smoothstep(.70, .90, mineral) * .5;
    } else if (clanSkin < 2.5) {
      // Azure: slate-blue basins, pale glacial shelves and quiet turquoise mineral seams.
      colour = mix(vec3(.13, .23, .34), vec3(.43, .59, .66), clamp(terrainValue * .65 + continent * .6, 0., 1.));
      float frost = smoothstep(.48, .75, continent) * smoothstep(.34, .66, mineral);
      colour = mix(colour, vec3(.62, .73, .72), frost * .42);
      colour = mix(colour, vec3(.24, .44, .51), sand * .34);
      float vein = 1. - smoothstep(.015, .04, abs(mineral - .54));
      colour += vec3(.025, .055, .06) * vein * .55;
    } else {
      // Warzone: scorched charcoal plates, ash/ochre channels and sparse cooling ember fissures.
      colour=mix(vec3(.115,.135,.17),vec3(.35,.32,.28),clamp(terrainValue*.55+continent*.55,0.,1.));
      colour=mix(colour,vec3(.48,.39,.24),sand*.36);
      float fracture=1.-smoothstep(.006,.024,abs(mineral-.51));
      colour*=1.-fracture*.28;
      colour+=vec3(.18,.065,.018)*fracture*smoothstep(.59,.82,continent);
      colour=mix(colour,vec3(.19,.20,.23),smoothstep(.61,.77,reliefValue)*.35);
    }
    colour *= 1. + (reliefValue-.44)*.84;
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
    if (scene.game.renderer.type === Phaser.WEBGL && scene.textures.exists(GROUND_TILE) && scene.textures.exists(SURFACE_MAP)) {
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
      this.shader = scene.add.shader(base, 0, 0, 16, 16, [GROUND_TILE, SURFACE_MAP]).setOrigin(0).setDepth(depth);
    } else {
      if (scene.textures.exists(SURFACE_MAP)) {
        const map=scene.textures.get(SURFACE_MAP).getSourceImage() as HTMLCanvasElement;
        this.tile=rasterCache.get(map);
        if(!this.tile){
          this.tile=map.getContext('2d')!.getImageData(0,0,map.width,map.height).data;
          rasterCache.set(map,this.tile);
        }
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
  // independently of screen DPR. One texture period spans the full map.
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
    const units=clientTune.render.planetRadius, texels=1024/TUNE.world.width;
    for(let j=0,i=0;j<height;j++){
      const y=((j+.5)/height-.5)*h/r;
      for(let l=0;l<width;l++,i+=4){
        const x=((l+.5)/width-.5)*w/r, d2=x*x+y*y;
        if(d2>=1){out[i+3]=0;continue;}
        const d=Math.sqrt(d2), z=Math.sqrt(1-d2), f=d>0?units*Math.asin(d)/d:units;
        const u=Math.floor((camera.x+x*f)*texels)&1023, v=Math.floor((camera.y+y*f)*texels)&1023;
        const idx=(v*1024+u)*4, facing=x*sun.x+y*sun.y+z*sun.z;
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
    }
  }
}

/** Phaser's Shader quad passes fragCoord with y up; the planet maths uses y down the screen. */
const FLIP_Y = -1;
