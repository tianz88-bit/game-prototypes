import { PRISMATIC, UNLOCKS } from '../../sim/unlocks';
import type Phaser from 'phaser';

// Original effect drawings on one shared atlas. Normal blending keeps the silhouettes solid.
const KEY = 'steroids-cel-effects';
const SIZE = 96;
const FRAMES = {
  slow: 5, cruise: 5, thrust: 5, ignition: 5, muzzle: 4, shield: 6, hull: 5, blast: 7, smoke: 7,
} as const;
type Effect = keyof typeof FRAMES;
const scenes = new WeakMap<Phaser.Scene, CelFx>();
export const celFxFor = (scene: Phaser.Scene) => scenes.get(scene);

function shape(c: CanvasRenderingContext2D, colour: string | CanvasGradient, points: number[]): void {
  c.beginPath();
  c.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  c.closePath();
  c.fillStyle = colour;
  c.fill();
}

function drawFlame(c: CanvasRenderingContext2D, effect: 'slow' | 'cruise' | 'thrust', frame: number, palette?:number[]): void {
  const colours: (string | CanvasGradient)[] = palette ? palette.slice(1).map(value=>'#'+value.toString(16).padStart(6,'0')) : {
    slow: ['#5442a3', '#af99ef', '#f5eaff'],
    cruise: ['#166d80', '#61dac8', '#eaffdf'],
    thrust: ['#2250aa', '#5fdaff', '#fff4ce'],
  }[effect];
  if (palette === PRISMATIC) {
    // Sweep the spectrum along the jet. Prebake all five poses for both renderers.
    const wave = 6*Math.sin(frame*2*Math.PI/5);
    for (let i=0;i<2;i++) {
      const gradient=c.createLinearGradient(18+wave,48,82+wave-i*10,48);
      const stops=i ? ['#ffffff','#52ffff','#66ffa1','#fff465','#ff8357','#ff51ca']
                    : ['#4898ff','#4d48ff','#994aff','#ff38ce','#ff534d','#ffb541'];
      stops.forEach((colour,j)=>gradient.addColorStop(j/(stops.length-1),colour));
      colours[i]=gradient;
    }
  }
  // Paint shock diamonds into the five existing frames. The narrow core and
  // coloured gaps stay visible over bright ground and in the Canvas renderer.
  if (effect === 'thrust') {
    const wave = Math.sin(frame * Math.PI * 2 / 5);
    const tip = 89 + 4*wave;
    shape(c, colours[0], [13,32,30,18,55,32,78,39,tip,48,78,57,55,64,30,78,13,64]);
    shape(c, colours[1], [13,36,28,26,45,40,56,34,74,43,tip,48,74,53,56,62,45,56,28,70,13,60]);
    for (let i=0;i<3;i++) {
      const centre = 26 + i*24 + i*wave*1.4;
      const radius = 14-i*4 + wave*(i===1 ? -2 : 2);
      shape(c, colours[2], [centre-11,48,centre,48-radius,centre+11,48,centre,48+radius]);
    }
    shape(c, '#ffffff', [13,42,31,48,13,54]);
    return;
  }
  const tips = [84, 76, 89, 80, 93];
  const k = tips[frame];
  const wobble = [2, -5, 6, -2, 3][frame];
  shape(c, colours[0], [13,46,22,25,38,23,56,29,68,35+wobble,k-12,39+wobble,k,48+wobble,70,54+wobble,57,64,32,70,19,63]);
  shape(c, colours[1], [14,46,23,31,43,30,59,37,76,48+wobble,59,54,41,63,23,61]);
  shape(c, colours[2], [13,46,23,38,39,37,50,43,(palette===PRISMATIC?42:59)+(frame%2)*9,48+wobble*.3,44,52,32,57,22,56]);
  shape(c, '#fcffff', [13,46,24,42,40,48,25,52]);
}

function drawFlash(c: CanvasRenderingContext2D, effect: 'ignition' | 'muzzle' | 'hull', f: number): void {
  const cool = effect === 'ignition';
  const edge = cool ? '#246bb4' : '#ae462b';
  const hot = cool ? '#7eeeff' : '#ffae59';
  const t = f / (FRAMES[effect] - 1);
  c.globalAlpha = 1 - t * .83;
  const root = effect === 'ignition' ? 14 : 28;
  const tip = 57 + t * 27;
  const flare = 20 - t * 13;
  shape(c, edge, [root,48,root+13,25+t*4,50,48-flare,tip,41+t*4,tip+5,49,55,49+flare,root+11,68-t*4]);
  shape(c, hot, [root,48,root+10,35,48,40,tip,46,50,54,root+12,59]);
  shape(c, '#fff6d5', [root,48,root+12,40,47,45,tip-10,47,49,50,root+11,55]);
  c.globalAlpha = 1;
}

function drawShield(c: CanvasRenderingContext2D, f: number): void {
  const t = f / (FRAMES.shield - 1), x = 34 - f * 2, open = 14 + f * 4;
  c.globalAlpha = 1 - t * .85;
  shape(c, '#3472b9', [x,48-open,x+19,28-f,x+39,37,x+47,48,x+39,60,x+19,68+f,x,48+open,x+16,60,x+22,48,x+16,36]);
  shape(c, '#88edff', [x+7,48-open,x+25,32-f,x+42,41,x+48,48,x+40,55,x+26,65+f,x+9,48+open,x+22,56,x+27,48,x+22,39]);
  shape(c, '#efffff', [x+23,41,x+42,42,x+49,48,x+40,53,x+24,55,x+32,48]);
  c.globalAlpha = 1;
}

function drawCloud(c: CanvasRenderingContext2D, effect: 'blast' | 'smoke', frame: number): void {
  const t = frame / (FRAMES[effect] - 1);
  const fire = effect === 'blast';
  const dark = fire ? '#642d44' : '#24283c';
  const light = fire ? '#ff934b' : '#535263';
  const core = fire ? '#ffda84' : '#726679';
  const outer: number[] = [], rim: number[] = [], inner: number[] = [];
  const radius = 17 + t * 20;
  for (let i = 0; i < 19; i++) {
    const angle = i / 19 * Math.PI * 2 - .18 * frame;
    const lobes = 1 + .15 * Math.sin(i * 4.12 + frame * .65) + .12 * Math.sin(i * 2.05 + frame * .40);
    const r = radius * lobes, x = Math.cos(angle) * r, y = Math.sin(angle) * r;
    outer.push(48+x,49+y);
    rim.push(46+x*.89,45+y*.84);
    inner.push(41+x*.60,41+y*.59);
  }
  c.globalAlpha = fire ? 1 - t * .68 : .7 * (1 - t * .92);
  shape(c, dark, outer);
  shape(c, light, rim);
  shape(c, core, inner);
  if(fire) {
    // Curl lit lobes out of the fireball, leaving dark gaps as they cool.
    // Drawn once in the atlas, with the same silhouette on Canvas and WebGL.
    for (let i=0; i<6; i++) {
      const a = i*Math.PI/3 + .22*t;
      const size = radius*(.36+.09*Math.cos(i*2.4+t));
      const d = radius*(.48+.21*t+.09*Math.sin(i*3.8));
      c.save();
      c.translate(48+Math.cos(a)*d, 48+Math.sin(a)*d);
      c.rotate(a);
      c.scale(size,size);
      shape(c, '#f65b32', [-.48,-.98,.55,-.79,1,.04,.66,.78,-.38,1,-.14,.36]);
      shape(c, '#ffae39', [-.61,-.92,.37,-.72,.81,-.08,.37,.73,-.62,.86,-.27,.17]);
      shape(c, frame < 4 ? '#fff3af' : '#ffcb55', [-.92,-.51,.08,-.61,.43,-.08,-.09,.53,-.98,.39]);
      c.restore();
    }
    // The dark near-side cut opens through the orange body as it expands.
    const cut = 11 + t * 15;
    shape(c, dark, [48+cut,53-cut*.42,65+cut*.35,47,70+cut*.22,58,58+cut*.18,67,41+cut*.43,65,51,57]);
    if(frame < 2)shape(c, '#fff7de', [37,45,29,35,47,39,54,26,55,43,69,46,55,51,50,62,46,52,31,54]);
  }
  c.globalAlpha = 1;
}

/** One baked texture, reused across fights and both renderers. */
function prepare(scene: Phaser.Scene): boolean {
  if (scene.textures.exists(KEY)) return true;
  const columns = 8;
  const flames=UNLOCKS.filter(u=>u.slot==='flame' && u.palette);
  const count = Object.values(FRAMES).reduce((a, b) => a + b, 0) + flames.length*FRAMES.thrust;
  const texture = scene.textures.createCanvas(KEY, SIZE * columns, SIZE * Math.ceil(count / columns));
  if (!texture) return false;
  const c = texture.context;
  let cell = 0;
  for (const effect of Object.keys(FRAMES) as Effect[]) {
    for (let f = 0; f < FRAMES[effect]; f++, cell++) {
      const x = cell % columns * SIZE, y = Math.floor(cell / columns) * SIZE;
      texture.add(effect + f, 0, x, y, SIZE, SIZE);
      c.save();
      c.translate(x, y);
      if (effect === 'slow' || effect === 'cruise' || effect === 'thrust') drawFlame(c, effect, f);
      else if (effect === 'shield') drawShield(c, f);
      else if (effect === 'blast' || effect === 'smoke') drawCloud(c, effect, f);
      else drawFlash(c, effect, f);
      c.restore();
    }
  }
  // Bake colour variants once so Canvas and WebGL share the same bright core.
  for(const {palette} of flames){
    for(let f=0;f<FRAMES.thrust;f++,cell++){
      const x=cell%columns*SIZE,y=Math.floor(cell/columns)*SIZE;
      texture.add('thrust'+palette![1]+'-'+f,0,x,y,SIZE,SIZE);
      c.save();
      c.translate(x,y);
      drawFlame(c,'thrust',f,palette);
      c.restore();
    }
  }
  texture.refresh();
  return true;
}

export class CelFx {
  readonly enabled: boolean;
  private readonly sprites: Phaser.GameObjects.Image[] = [];
  private used = 0;

  constructor(private readonly scene: Phaser.Scene) {
    this.enabled = new URLSearchParams(location.search).get('celFx') !== '0' && prepare(scene);
    if (this.enabled) scenes.set(scene, this);
    scene.events.once('shutdown', () => scenes.delete(scene));
  }

  private target?: Phaser.GameObjects.Layer;
  begin(target?: Phaser.GameObjects.Layer): void {
    // Hangar rebuilds destroy the previous layer and its pooled sprites.
    if (target !== this.target) {
      this.sprites.length = 0;
      this.target = target;
    }
    this.used = 0;
  }
  end(): void { for (let i = this.used; i < this.sprites.length; i++) this.sprites[i].setVisible(false); }

  draw(effect: Effect, x: number, y: number, w: number, h: number, rotation: number, progress: number, alpha = 1, palette?:number[]|null): void {
    if (!this.enabled || this.used >= 96 || progress < 0 || progress >= 1 || alpha <= 0) return;
    const prefix=effect==='thrust' && palette ? effect+palette[1]+'-' : effect;
    const frame = prefix + Math.floor(progress * FRAMES[effect]);
    const image = this.sprites[this.used] ?? this.scene.add.image(0, 0, KEY, frame);
    if (!this.sprites[this.used]) this.target?.add(image);
    this.sprites[this.used++] = image;
    const exhaust = effect === 'slow' || effect === 'cruise' || effect === 'thrust' || effect === 'ignition';
    image.setFrame(frame).setPosition(x, y).setDisplaySize(w, h).setRotation(rotation)
      .setOrigin(exhaust ? .145 : effect === 'muzzle' || effect === 'hull' ? .29 : .5, .5)
      .setAlpha(alpha).setDepth(exhaust ? 19.6 : effect === 'shield' || effect === 'muzzle' ? 24.1 : 19.1).setVisible(true);
  }
}
