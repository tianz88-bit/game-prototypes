// The Warfield model kit: codex's reference sheets (art request 4a04a1fb, items 01-63) are drawn
// from a parametric part list, ported here so the game builds exactly what the sheets show.
// A part is a primitive in metres: x east, y north (kit space), z up from the ground; x and y
// are the part's centre, z its base. Fractions of the model's W, D and H are scaled at build
// time, so a model fits whatever footprint the map gives it.

export type Shape = 'box' | 'chamfer' | 'cyl' | 'cone' | 'dome' | 'ball' | 'ring' | 'gable' | 'vault' | 'wedge' | 'saw';

export interface Part {
  t: Shape;
  x: number; y: number; z: number;
  w: number; d: number; h: number;
  c: string;
  label: string;
}

/** Kit palette roles: wall, roof, trim, glass, metal, foliage, ground, shadow. */
export const PAL = ['#C2BFB2', '#AFB5B1', '#D4CDBF', '#849799', '#888F8E', '#A0AB90', '#ACA694', '#737C7B'];
export const ROLE = { wall: 0, roof: 1, trim: 2, glass: 3, metal: 4, foliage: 5, ground: 6, shadow: 7 } as const;

export type Kind =
  | 'wall' | 'gate' | 'tower' | 'breach'
  | 'hangar' | 'ops' | 'warehouse' | 'shed' | 'factory' | 'foundry' | 'house' | 'flat' | 'mid' | 'office' | 'ministry' | 'school' | 'shop' | 'ruin' | 'library'
  | 'towercab' | 'chimney' | 'obelisk' | 'crane' | 'tankfuel' | 'bund'
  | 'bridge' | 'causeway' | 'jetty' | 'railbridge' | 'ford' | 'embank' | 'rail' | 'field' | 'home' | 'base'
  | 'container' | 'wagon' | 'car' | 'truck' | 'bus' | 'fuellorry' | 'wreck' | 'boat'
  | 'tree' | 'hedge' | 'planter' | 'berm' | 'sandbag' | 'stone' | 'barrier' | 'picket' | 'mesh' | 'stall' | 'awning'
  | 'clutter' | 'lamp' | 'bench' | 'bollard' | 'shelter' | 'piers' | 'mine' | 'capture' | 'soldier';

/** One model of the kit at W × D × H metres (variant v), as codex's kits.py builds it. */
export function build(kind: Kind, W: number, D: number, H: number, v = 0): Part[] {
  const P: Part[] = [];
  const col = (c: number | string) => (typeof c === 'number' ? PAL[c] : c);
  const a = (label: string, t: Shape, c: number | string, x: number, y: number, z: number, w: number, d: number, h: number) =>
    P.push({ t, x: x * W, y: y * D, z: z * H, w: w * W, d: d * D, h: h * H, c: col(c), label });
  const box = (label: string, c: number | string, x: number, y: number, z: number, w: number, d: number, h: number) => a(label, 'box', c, x, y, z, w, d, h);
  const posts = (xx: number[], yy: number[], z: number, w: number, d: number, h: number, c: number | string = 0, t: Shape = 'box', label = 'post') => {
    for (const x of xx) for (const y of yy) a(label, t, c, x, y, z, w, d, h);
  };
  const body = (z = 0, h = 0.68) => a('wall block', 'chamfer', 0, 0, 0, z, 1, 1, h);
  const roof = (z = 0.68, h = 0.32, t: Shape = 'gable') => a('roof section', t, 1, 0, 0, z, 1, 1, h);
  const windows = (z = 0.35) => box('glazing', 3, 0, -0.493, z, 0.72, 0.014, 0.13);

  switch (kind) {
    case 'wall':
      box('wall course', 0, 0, 0, 0, 1, 1, 0.68); box('wall walk', 2, 0, 0, 0.68, 1, 1, 0.12); box('outer parapet', 0, 0, -0.39, 0.8, 1, 0.22, 0.09);
      posts([-0.44, -0.22, 0, 0.22, 0.44], [-0.39], 0.89, 0.12, 0.22, 0.11, 0, 'box', 'merlon');
      break;
    case 'gate':
      posts([-0.4375, 0.4375], [0], 0, 0.125, 1, 0.82, 0, 'box', 'gate pier'); posts([-0.4375, 0.4375], [0], 0.82, 0.125, 1, 0.18, 2, 'box', 'pier cap');
      break;
    case 'tower':
      body(0, 0.8); roof(0.8, 0.08, 'chamfer');
      posts([-0.41, 0, 0.41], [-0.41, 0.41], 0.88, 0.18, 0.18, 0.12, 0, 'box', 'corner crenel');
      posts([-0.41, 0.41], [0], 0.88, 0.18, 0.18, 0.12, 0, 'box', 'side crenel');
      break;
    case 'breach':
      ([[-0.43, 0.12, 0, 1], [-0.28, -0.12, 0, 0.62], [0.4, -0.05, 0, 0.87], [0.29, 0.18, 0, 0.49], [-0.43, 0.12, 0.5, 0.53], [0.43, 0.1, 0.38, 0.41]] as const)
        .forEach(([x, y, z, s], k) => a('fallen block', 'wedge', k % 2 ? 0 : 6, x, y, z, 0.14, 0.49, s * 0.66));
      break;
    case 'library':
      a('podium', 'chamfer', 2, 0, 0, 0, 1, 1, 0.14); a('drum', 'cyl', 0, 0, 0.02, 0.14, 0.77, 0.82, 0.46); a('dome', 'dome', 1, 0, 0.02, 0.6, 0.8, 0.85, 0.4);
      posts([-0.3, -0.1, 0.1, 0.3], [-0.39], 0.14, 0.06, 0.07, 0.37, 2, 'cyl', 'column'); box('entablature', 2, 0, -0.39, 0.51, 0.7, 0.16, 0.09);
      break;
    case 'foundry':
      box('yard pad', 6, 0, 0, 0, 1, 1, 0.015);
      for (const x of [-0.22, 0.22]) { box('hall', 0, x, 0, 0.015, 0.36, 0.72, 0.78); a('hall roof', 'gable', 1, x, 0, 0.795, 0.38, 0.75, 0.205); }
      for (const s of [-1, 1]) for (const t of [-0.31, 0.31]) { box('yard wall', 0, s * 0.49, t, 0.015, 0.02, 0.35, 0.22); box('yard wall', 0, t, s * 0.49, 0.015, 0.35, 0.02, 0.22); }
      break;
    case 'school':
      box('campus path', 6, 0, 0, 0, 1, 1, 0.01);
      for (const x of [-0.35, 0.35]) { box('classroom wing', 0, x, 0, 0.01, 10 / W, 0.9, 8.5 / H); box('wing cap', 1, x, 0, 0.01 + 8.5 / H, 10 / W, 0.9, 0.39 / H); }
      box('assembly hall', 0, 0, 0.19, 0.01, 0.38, 0.53, 0.84); a('hall roof', 'gable', 1, 0, 0.19, 0.85, 0.39, 0.55, 0.15); box('gym', 2, 0, -0.26, 0.01, 0.39, 0.32, 7.89 / H);
      break;
    case 'ruin':
      a('slab', 'chamfer', 6, 0, 0, 0, 1, 1, 0.1); box('standing gable', 0, -0.45, 0, 0.1, 0.1, 0.9, 0.9); box('broken return', 0, 0, 0.43, 0.1, 0.82, 0.12, 0.36);
      a('roof fall', 'wedge', 1, 0.1, -0.07, 0.1, 0.6, 0.63, 0.22);
      break;
    case 'hangar': case 'ops': case 'warehouse': case 'shed': case 'factory': case 'house': case 'flat': case 'mid': case 'office': case 'ministry': case 'shop': {
      const tall = kind === 'office' || kind === 'flat' || kind === 'mid';
      const stories = tall ? 3 : 1;
      const rh = kind === 'hangar' || kind === 'house' || kind === 'factory' ? 0.38 : 0.14;
      for (let j = 0; j < stories; j++) {
        box('storey', 0, 0, 0, (j * (1 - rh)) / stories, 0.98, 0.98, (1 - rh) / stories);
        if (tall) box('window band', 3, 0, -0.492, ((j + 0.35) * (1 - rh)) / stories, 0.76, 0.012, (0.2 * (1 - rh)) / stories);
      }
      if (kind === 'factory') {
        for (const x of [-0.375, -0.125, 0.125, 0.375]) { a('north light', 'saw', 1, x, 0, 1 - rh, 0.25, 1, rh); box('clerestory', 3, x + 0.12, 0, 1 - rh, 0.01, 0.92, 0.8 * rh); }
      } else {
        roof(1 - rh, rh, kind === 'hangar' ? 'vault' : (kind === 'house' || kind === 'warehouse' || kind === 'shed') && v !== 2 ? 'gable' : 'chamfer');
      }
      if (kind === 'hangar' || kind === 'warehouse' || kind === 'shed') {
        box('closed loading door', 4, 0, -0.495, 0.015, 0.81, 0.01, 0.48); box('door seam', 7, 0, -0.5, 0.015, 0.012, 0.006, 0.48);
      } else if (kind === 'ministry') {
        posts([-0.36, -0.18, 0, 0.18, 0.36], [-0.47], 0, 0.065, 0.07, 0.8, 2, v === 0 ? 'cyl' : 'box', 'pilaster');
      } else if (kind === 'ops' || kind === 'house') {
        windows(); box('entry', 4, v % 2 ? -0.23 : 0.23, -0.495, 0, 0.13, 0.013, 0.32);
      } else if (kind === 'mid') {
        box('shop canopy', 2, 0, -0.49, 0.18, 0.84, 0.06, 0.035);
      }
      if (v && (kind === 'house' || kind === 'flat' || kind === 'office' || kind === 'warehouse' || kind === 'shed' || kind === 'mid')) {
        a('annex', 'chamfer', 2, v === 1 ? -0.28 : 0.28, -0.28, 0.03, 0.4, 0.42, 0.5);
      }
      break;
    }
    case 'towercab':
      a('base', 'chamfer', 2, 0, 0, 0, 0.8, 0.8, 0.1); box('shaft', 0, 0, 0, 0.1, 0.48, 0.48, 0.62); a('cab apron', 'chamfer', 2, 0, 0, 0.72, 1, 1, 0.04);
      a('glass cab', 'chamfer', 3, 0, 0, 0.76, 0.95, 0.95, 0.15); roof(0.91, 0.035, 'chamfer'); a('antenna', 'cyl', 4, 0.2, 0.12, 0.945, 0.035, 0.035, 0.055);
      break;
    case 'chimney':
      a('plinth', 'box', 0, 0, 0, 0, 1, 1, 0.1); a('flue', 'cyl', 6, 0, 0, 0.1, 0.76, 0.76, 0.84); a('lip', 'cyl', 4, 0, 0, 0.94, 0.84, 0.84, 0.06);
      break;
    case 'obelisk':
      a('plinth', 'chamfer', 2, 0, 0, 0, 1, 1, 0.1); a('shaft', 'wedge', 0, 0, 0, 0.1, 0.68, 0.66, 0.79); a('crown', 'cone', 2, 0, 0, 0.89, 0.43, 0.64, 0.11);
      break;
    case 'crane':
      box('4 m footing', 0, -0.39, 0, 0, 4 / W, 1, 0.06); box('mast', 4, -0.39, 0, 0.06, 0.085, 0.35, 0.77); box('cab', 3, -0.39, 0, 0.83, 0.16, 0.66, 0.13);
      box('boom', 4, 0, 0, 0.96, 1, 0.23, 0.04); box('hoist', 4, 0.44, 0, 0.52, 0.015, 0.05, 0.44);
      break;
    case 'tankfuel':
      a('tank shell', 'cyl', 0, 0, 0, 0, 1, 1, 0.91); a('tank cap', 'dome', 1, 0, 0, 0.91, 1, 1, 0.09);
      break;
    case 'bund':
      for (const x of [-0.25, 0.25]) a('storage tank', 'cyl', 0, x, 0, 0, 7 / W, 7 / D, 1);
      for (const s of [-1, 1]) { box('bund long', 6, 0, 0.48 * s, 0, 1, 0.04, 0.17); box('bund return', 6, 0.49 * s, 0, 0, 0.02, 0.94, 0.17); }
      break;
    case 'bridge': case 'causeway': case 'jetty': case 'railbridge': case 'ford': case 'embank': case 'rail': case 'field': case 'home': case 'base': {
      const deck = kind === 'bridge' || kind === 'jetty' || kind === 'railbridge';
      const ground = kind === 'rail' || kind === 'field' || kind === 'ford' || kind === 'base' || kind === 'home';
      box('ground or deck', ground ? 6 : 1, 0, 0, deck ? 0.55 : 0, 1, 1, deck ? 0.24 : 0.7);
      if (deck) {
        posts([-0.35, 0.35], [-0.33, 0.33], 0, 0.09, 0.12, 0.55, 0, 'box', 'pier');
        for (const y of [-0.47, 0.47]) box('edge beam', 4, 0, y, 0.79, 1, 0.04, 0.21);
        if (kind === 'bridge' && v === 0) a('pivot drum', 'cyl', 4, 0, 0, 0, 0.22, 0.78, 0.55);
      }
      if (kind === 'rail') {
        for (const x of [-0.44, -0.23, 0, 0.23, 0.44]) box('sleeper strip', 4, x, 0, 0.7, 0.045, 0.96, 0.09);
        for (const y of [-0.43, -0.33, -0.18, -0.08, 0.08, 0.18, 0.33, 0.43]) box('rail', 7, 0, y, 0.79, 1, 0.016, 0.21);
      }
      if (kind === 'field') {
        for (const s of [-1, 1]) {
          posts([s * 0.465], [-0.15, 0.15], 0.7, 0.014, 0.023, 0.28, 2, 'box', 'goal upright'); box('crossbar', 2, s * 0.465, 0, 0.98, 0.014, 0.32, 0.02);
          box('touch line', 2, 0, s * 0.46, 0.7, 0.95, 0.008, 0.005);
        }
        box('halfway line', 2, 0, 0, 0.7, 0.008, 0.92, 0.005);
      }
      if (kind === 'home' || kind === 'base' || kind === 'causeway' || kind === 'ford' || kind === 'embank') {
        for (const s of [-1, 1]) box('edge strip', 2, 0, s * 0.47, 0.7, 1, 0.05, 0.3);
        if (kind === 'home' || kind === 'base') for (const x of [-0.3, 0, 0.3]) box('bay marking', 2, x, 0, 0.7, 0.012, 0.67, 0.03);
      }
      break;
    }
    case 'container':
      for (let j = 0; j < v + 1; j++) {
        const zz = j / (v + 1), hh = 1 / (v + 1);
        box('container', 0, 0, 0, zz, 1, 1, hh);
        for (const x of [-0.37, -0.18, 0, 0.18, 0.37]) box('rib', 2, x, -0.494, zz + 0.04 * hh, 0.024, 0.015, 0.9 * hh);
      }
      break;
    case 'boat':
      a('hull', 'chamfer', 4, 0, 0, 0, 1, 1, 0.55); a('cockpit', 'chamfer', 0, 0.13, 0, 0.55, 0.42, 0.68, 0.45);
      break;
    case 'wagon': case 'car': case 'truck': case 'bus': case 'fuellorry': case 'wreck':
      if (kind === 'wreck' && v === 2) {
        a('burnt cabin', 'chamfer', 7, -0.15, 0, 0, 0.47, 0.48, 0.76); box('tail', 4, 0.25, 0, 0.35, 0.5, 0.12, 0.16); box('fallen rotor', 4, -0.13, 0, 0.76, 0.08, 1, 0.24);
        break;
      }
      box('undercarriage', 7, 0, 0, 0, 0.86, 0.76, 0.2); a('body', 'chamfer', kind === 'wreck' ? 6 : 0, 0, 0, 0.2, 1, 1, 0.34);
      if (kind === 'wagon' && v === 1) box('low deck', 1, 0, 0, 0.54, 0.98, 1, 0.12);
      else if (kind === 'fuellorry' || (kind === 'wagon' && v === 2)) { a('rounded tank', 'vault', 1, -0.14, 0, 0.54, 0.68, 0.91, 0.46); box('cab', 0, 0.34, 0, 0.54, 0.27, 0.85, 0.42); }
      else {
        a('upper body', 'chamfer', kind === 'wreck' || (kind === 'car' && v) ? 7 : 1, 0.05, 0, 0.54, kind === 'car' ? 0.64 : 0.87, 0.85, 0.46);
        if (kind === 'car' || kind === 'bus' || kind === 'truck') box('glass band', 3, 0.06, -0.43, 0.63, kind === 'car' ? 0.56 : 0.78, 0.012, 0.22);
        if (kind === 'wreck' && (v === 0 || v === 3)) box('broken mount', 7, -0.22, 0, 0.84, 0.55, 0.12, 0.15);
      }
      break;
    case 'tree':
      a('trunk', 'cyl', 6, 0, 0, 0, 0.17, 0.17, 0.49); a('canopy', v === 1 ? 'cone' : 'ball', 5, 0, 0, 0.34, 1, 1, 0.66);
      break;
    case 'hedge': a('hedge', 'chamfer', 5, 0, 0, 0, 1, 1, 1); break;
    case 'planter': a('stone tub', 'chamfer', 0, 0, 0, 0, 1, 1, 0.48); a('shrub', 'ball', 5, 0, 0, 0.43, 0.92, 0.9, 0.57); break;
    case 'berm':
      for (const s of [-1, 1]) a('side bank', 'wedge', 6, s * 0.4, 0, 0, 0.2, 1, 1);
      a('rear berm', 'wedge', 6, 0, 0.4, 0, 0.82, 0.2, 1);
      break;
    case 'barrier': case 'stone': a('wall foot', 'wedge', 0, 0, 0, 0, 1, 1, 0.4); box('wall cap', 2, 0, 0, 0.4, 0.95, 0.57, 0.6); break;
    case 'sandbag':
      for (let j = 0; j < 2; j++) for (let k = 0; k < 3; k++) a('bag', 'chamfer', 6, (k - 1) * 0.3 + (j - 0.5) * 0.08, v && k === 2 ? 0.22 : 0, j * 0.5, 0.32, v ? 0.54 : 1, 0.5);
      break;
    case 'mesh': case 'picket': case 'piers': {
      const count = kind !== 'picket' ? 3 : 8;
      posts(Array.from({ length: count }, (_, i) => -0.46 + (i * 0.92) / (count - 1)), [0], 0, 0.08, 1, 1, 2, 'box', 'upright');
      for (const z of [0.28, 0.73]) box('rail', kind === 'mesh' ? 4 : 0, 0, 0, z, 1, 0.3, 0.08);
      if (kind === 'mesh') for (let k = 0; k < 8; k++) box('mesh upright', 4, (k - 3.5) / 8, 0, 0.15, 0.008, 0.14, 0.71);
      break;
    }
    case 'shelter': case 'stall':
      posts([-0.41, 0.41], [-0.36, 0.36], 0, 0.055, 0.07, 0.85, 4, 'box', 'post'); a('canopy', kind === 'stall' ? 'gable' : 'chamfer', 1, 0, 0, 0.85, 1, 1, 0.15);
      box('counter or seat', 0, 0, 0.12, 0.33, 0.81, 0.55, 0.08);
      break;
    case 'awning': a('fabric', 'saw', 0, 0, 0, 0.12, 1, 1, 0.88); box('valance', 2, -0.47, 0, 0, 0.06, 1, 0.24); break;
    case 'clutter': a('housing', (['chamfer', 'cyl', 'cyl', 'box'] as const)[v], 4, 0, 0, 0, 1, 1, 0.81); a('cap', 'chamfer', 1, 0, 0, 0.81, 0.94, 0.94, 0.19); break;
    case 'lamp': a('pole', 'cyl', 4, -0.43, 0, 0, 0.14, 0.19, 0.92); box('arm', 4, 0, 0, 0.9, 1, 0.21, 0.05); a('lamp head', 'chamfer', 2, 0.32, 0, 0.87, 0.35, 1, 0.13); break;
    case 'bench':
      posts([-0.34, 0.34], [0], 0, 0.12, 0.73, 0.44, 4, 'box', 'foot'); box('seat', 6, 0, 0, 0.44, 1, 1, 0.12); box('backrest', 6, 0, 0.44, 0.55, 1, 0.12, 0.45);
      break;
    case 'bollard': a('foot', 'cyl', 0, 0, 0, 0, 1, 1, 0.18); a('body', 'cyl', 4, 0, 0, 0.18, 0.67, 0.67, 0.64); a('cap', 'cyl', 4, 0, 0, 0.82, 0.92, 0.92, 0.18); break;
    case 'mine': a('toy disc', 'cyl', 4, 0, 0, 0, 1, 1, 0.7); a('indicator', 'cyl', '#DFB372', 0, 0, 0.7, 0.48, 0.48, 0.3); break;
    case 'capture': {
      const team = [PAL[7], '#3D7FE0', '#E0483D'][v];
      a('zone ring', 'ring', team, 0, 0, 0, 1, 1, 0.01); a('pole', 'cyl', 4, 0, 0, 0.01, 0.01, 0.01, 0.99); box('flag', team, 0.05, 0, 0.72, 0.1, 0.009, 0.25);
      break;
    }
    case 'soldier':
      posts([-0.25, 0.25], [0], 0, 0.32, 0.63, 0.39, 7, 'box', 'boot'); a('coat', 'chamfer', '#3D7FE0', 0, 0, 0.36, 0.88, 0.7, 0.36);
      a('helmet', 'ball', 4, 0, 0, 0.71, 0.86, 0.76, 0.29); box('carried toy prop', 4, 0.36, 0, 0.56, 0.2, 1, v === 0 ? 0.12 : 0.24);
      break;
  }
  return P;
}

/** Keep decorative seams inside the model's bounding rectangle (roster.py does this per sheet). */
export function clampParts(P: Part[], W: number, D: number): Part[] {
  return P.map((p) => ({ ...p, x: Math.max(-W / 2 + p.w / 2, Math.min(W / 2 - p.w / 2, p.x)), y: Math.max(-D / 2 + p.d / 2, Math.min(D / 2 - p.d / 2, p.y)) }));
}

/** Recolour the wall and ground roles (roster.py's per-variant paints). */
export function repaint(P: Part[], c: string): Part[] {
  return P.map((p) => (p.c === PAL[0] || p.c === PAL[6] ? { ...p, c } : p));
}

/** Container paints from sheet 13. */
export const CONTAINER_PAINTS = ['#A8AAA0', '#A9A196', '#929D9B', '#A69B8E', '#9A998F'];
/** Shop awning cloths from sheet 30 (linen, sage, mushroom, fog). */
export const AWNING_CLOTH = ['#C2BFB2', '#A5AD9F', '#A59C91', '#ADB4B3'];
/** Sheet 27's glass tower and sheet 21's brick-toned stack. */
export const GLASS_TOWER = '#929F9F';
export const BRICK_STACK = '#9B897C';
/** Sheet 46's burnt sedan, and the wreck graphite. */
export const BURNT = '#676963';
