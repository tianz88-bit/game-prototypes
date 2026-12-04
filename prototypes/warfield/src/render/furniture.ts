// Street furniture along the sidewalks of gridded districts: lamp posts, benches, bollards at the
// corners and the odd bus shelter. Render only, like trees: ground vehicles knock them over as they
// drive through, and nothing in the sim knows they exist. One InstancedMesh (plus outline) per kind.
import * as THREE from 'three';
import { inRect, type GameMap, type Rect } from '../../sim/map';
import { makeRng } from '../../sim/rng';
import { ENV_LINE, cyl, mergeParts, mute, outlineMat, toonMat, type Part } from './toon';

type Kind = 'lamp' | 'bench' | 'bollard' | 'shelter';
interface Item { kind: Kind; i: number; x: number; y: number; r: number; down: number; fx: number; fy: number }

const BOX = new THREE.BoxGeometry(1, 1, 1);
const b = (c: string, s: [number, number, number], p: [number, number, number]): Part => ({ g: BOX, c: mute(c), s, p });

/** Models face +z (towards the street). Origin at the foot, on the sidewalk. */
function model(kind: Kind): THREE.BufferGeometry {
  const metal = '#5d6463', wood = '#8a6f55';
  switch (kind) {
    case 'lamp':
      return mergeParts([
        { g: cyl(0.16, 0.2, 0.4, 8), c: mute(metal), p: [0, 0.2, 0] },
        { g: cyl(0.07, 0.09, 4.4, 6), c: mute(metal), p: [0, 2.4, 0] },
        b(metal, [0.1, 0.1, 1.3], [0, 4.55, 0.6]),
        b(metal, [0.34, 0.16, 0.6], [0, 4.5, 1.2]),
        b('#f1ead2', [0.26, 0.04, 0.48], [0, 4.41, 1.2]),
      ]);
    case 'bench':
      return mergeParts([
        b(wood, [1.7, 0.08, 0.42], [0, 0.46, 0]),
        b(wood, [1.7, 0.36, 0.07], [0, 0.72, -0.2]),
        b(metal, [0.08, 0.46, 0.4], [-0.72, 0.23, 0]),
        b(metal, [0.08, 0.46, 0.4], [0.72, 0.23, 0]),
      ]);
    case 'bollard':
      return mergeParts([
        { g: cyl(0.14, 0.16, 0.9, 8), c: mute('#4f5352'), p: [0, 0.45, 0] },
        { g: cyl(0.145, 0.145, 0.1, 8), c: '#e4e0d6', p: [0, 0.72, 0] },
      ]);
    case 'shelter':
      return mergeParts([
        b('#6a706f', [3.4, 0.12, 1.6], [0, 2.45, 0]),
        b('#a9b9b9', [3.2, 2.0, 0.06], [0, 1.35, -0.7]),
        b('#a9b9b9', [0.06, 2.0, 1.2], [-1.6, 1.35, -0.1]),
        b('#6a706f', [0.1, 2.4, 0.1], [-1.6, 1.2, 0.7]),
        b('#6a706f', [0.1, 2.4, 0.1], [1.6, 1.2, 0.7]),
        b('#6a706f', [0.1, 2.4, 0.1], [1.6, 1.2, -0.7]),
        b(wood, [2.2, 0.08, 0.4], [0.2, 0.46, -0.45]),
        b('#c9a24a', [0.9, 1.4, 0.05], [1.0, 1.4, -0.66]),
      ]);
  }
}

const KINDS: Kind[] = ['lamp', 'bench', 'bollard', 'shelter'];
const MAX = 900;

export class FurnitureView {
  readonly group = new THREE.Group();
  private readonly items: Item[] = [];
  private readonly meshes = new Map<Kind, THREE.InstancedMesh>();
  private readonly lines: THREE.InstancedMesh[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly v = new THREE.Vector3();
  private readonly one = new THREE.Vector3(1, 1, 1);

  constructor(map: GameMap, keepOut: (x: number, y: number) => boolean) {
    const rng = makeRng(map.districts[0] * 53 + map.districts[1] * 11 + 5);
    const free = (x: number, y: number, pad: number) => !keepOut(x, y) && !map.buildings.some((bd) => inRect(bd, x, y, pad));
    const add = (kind: Kind, x: number, y: number, r: number) => { if (this.items.length < MAX) this.items.push({ kind, i: 0, x, y, r, down: 0, fx: 0, fy: 0 }); };
    for (const blk of map.layout.blocks) {
      // Each edge of the block: a line along the sidewalk 0.9 m in from the kerb, facing the street.
      const edges: { a: [number, number]; d: [number, number]; len: number; r: number }[] = [
        { a: [blk.x0, blk.y0 + 0.9], d: [1, 0], len: blk.x1 - blk.x0, r: Math.PI },
        { a: [blk.x0, blk.y1 - 0.9], d: [1, 0], len: blk.x1 - blk.x0, r: 0 },
        { a: [blk.x0 + 0.9, blk.y0], d: [0, 1], len: blk.y1 - blk.y0, r: -Math.PI / 2 },
        { a: [blk.x1 - 0.9, blk.y0], d: [0, 1], len: blk.y1 - blk.y0, r: Math.PI / 2 },
      ];
      for (const ed of edges) {
        if (ed.len < 10) continue;
        const at = (t: number): [number, number] => [ed.a[0] + ed.d[0] * t, ed.a[1] + ed.d[1] * t];
        // Lamps at a steady pitch, centred on the edge.
        const n = Math.max(1, Math.floor((ed.len - 12) / 15));
        const step = (ed.len - 12) / n;
        for (let k = 0; k <= n; k++) { const [x, y] = at(6 + k * step); if (free(x, y, 0.6)) add('lamp', x, y, ed.r); }
        // A bus shelter on some long edges, otherwise a bench or two between lamps.
        const mid = at(ed.len / 2 + step / 2);
        const shelter = ed.len > 34 && rng() < 0.35;
        if (shelter) {
          const [x, y] = mid;
          const sx = x + Math.sin(ed.r) * 0.3, sy = y + Math.cos(ed.r) * 0.3;
          if (free(sx, sy, 2.0)) add('shelter', sx, sy, ed.r);
        }
        for (let k = 0; k < n; k++) {
          if (rng() > 0.4) continue;
          const [x, y] = at(6 + (k + 0.5) * step);
          if (shelter && Math.hypot(x - mid[0], y - mid[1]) < 4) continue;
          if (free(x, y, 1.0)) add('bench', x, y, ed.r);
        }
      }
      // Bollards round each corner, where pedestrians cross.
      for (const [cx, cy, sx, sy] of [[blk.x0, blk.y0, 1, 1], [blk.x1, blk.y0, -1, 1], [blk.x0, blk.y1, 1, -1], [blk.x1, blk.y1, -1, -1]]) {
        if (blk.x1 - blk.x0 < 12 || blk.y1 - blk.y0 < 12) break;
        for (const [ox, oy] of [[0.7, 2.2], [0.7, 3.4], [2.2, 0.7], [3.4, 0.7]]) {
          const x = cx + sx * ox, y = cy + sy * oy;
          if (free(x, y, 0.4)) add('bollard', x, y, 0);
        }
      }
    }
    for (const kind of KINDS) {
      const list = this.items.filter((it) => it.kind === kind);
      if (!list.length) continue;
      const geo = model(kind);
      const mesh = new THREE.InstancedMesh(geo, toonMat({ vertexColors: true, env: true }), list.length);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      const line = new THREE.InstancedMesh(geo, outlineMat(ENV_LINE, 0.05), list.length);
      line.instanceMatrix = mesh.instanceMatrix;
      line.frustumCulled = false;
      mesh.add(line);
      this.lines.push(line);
      list.forEach((it, i) => { it.i = i; this.place(mesh, it); });
      this.meshes.set(kind, mesh);
      this.group.add(mesh);
    }
  }

  private place(mesh: THREE.InstancedMesh, it: Item) {
    this.e.set(it.fy * it.down * 1.5, it.r, -it.fx * it.down * 1.5, 'YXZ');
    if (it.down && it.kind !== 'lamp') this.e.set(0, it.r, 0);
    this.q.setFromEuler(this.e);
    // Low things are flattened where they stand; lamps fall over.
    const flat = it.down && it.kind !== 'lamp' ? 0.25 : 1;
    this.m.compose(this.v.set(it.x, 0.135, it.y), this.q, this.one.set(1, flat, 1));
    mesh.setMatrixAt(it.i, this.m);
  }

  setOutlines(on: boolean) { for (const l of this.lines) l.visible = on; }

  /** A ground vehicle at (x, y) knocks over what it drives into. Returns where things fell. */
  knock(x: number, y: number, heading: number, onHit: (x: number, y: number) => void) {
    for (const it of this.items) {
      if (it.down || Math.abs(it.x - x) > 2.6 || Math.abs(it.y - y) > 2.6) continue;
      it.down = 1;
      it.fx = Math.cos(heading); it.fy = Math.sin(heading);
      const mesh = this.meshes.get(it.kind)!;
      this.place(mesh, it);
      mesh.instanceMatrix.needsUpdate = true;
      onHit(it.x, it.y);
    }
  }

  dispose() {
    for (const m of this.meshes.values()) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); }
    for (const l of this.lines) { (l.material as THREE.Material).dispose(); l.dispose(); }
  }
}
