// Street furniture along the sidewalks of gridded districts: lamp posts, benches, bollards at the
// corners and the odd bus shelter. Render only, like trees: ground vehicles knock them over as they
// drive through, and nothing in the sim knows they exist. One InstancedMesh (plus outline) per kind.
import * as THREE from 'three';
import { inRect, type GameMap, type Rect } from '../../sim/map';
import { makeRng } from '../../sim/rng';
import { ENV_LINE, outlineMat, toonMat } from './toon';
import { build } from './kit';
import { mergeKit } from './kitGeo';

type Kind = 'lamp' | 'bench' | 'bollard' | 'shelter';
interface Item { kind: Kind; i: number; mesh?: THREE.InstancedMesh; x: number; y: number; r: number; down: number; fx: number; fy: number }

/** Models face +z (towards the street). Origin at the foot, on the sidewalk. Codex's sheets 53-56. */
function model(kind: Kind): THREE.BufferGeometry {
  switch (kind) {
    case 'lamp': {
      // The pole stands at the origin and the arm reaches out over the street (+z).
      const W = 1.8;
      return mergeKit(build('lamp', W, 0.55, 5).map((p) => ({ ...p, x: p.x + 0.43 * W })), -Math.PI / 2);
    }
    case 'bench': return mergeKit(build('bench', 2.1, 0.75, 0.95));
    case 'bollard': return mergeKit(build('bollard', 0.55, 0.55, 1));
    case 'shelter': return mergeKit(build('shelter', 4.5, 1.8, 2.7));
  }
}

const KINDS: Kind[] = ['lamp', 'bench', 'bollard', 'shelter'];
const MAX = 900;

export class FurnitureView {
  readonly group = new THREE.Group();
  private readonly items: Item[] = [];
  private readonly meshes: THREE.InstancedMesh[] = [];
  private readonly lines: THREE.InstancedMesh[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly v = new THREE.Vector3();
  private readonly one = new THREE.Vector3(1, 1, 1);

  constructor(map: GameMap, keepOut: (x: number, y: number) => boolean) {
    const rng = makeRng(map.districts[0] * 53 + map.districts[1] * 11 + 5);
    const free = (x: number, y: number, pad: number) => !keepOut(x, y) && !map.buildings.some((bd) => inRect(bd, x, y, pad)) && !map.layout.avenues.some((av) => inRect(av, x, y, pad + 0.4));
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
    // One mesh per kind per map tile, so the camera skips the tiles off screen.
    const TILE = 96;
    for (const kind of KINDS) {
      const tiles = new Map<number, Item[]>();
      for (const it of this.items) {
        if (it.kind !== kind) continue;
        const t = Math.floor(it.x / TILE) * 64 + Math.floor(it.y / TILE);
        const l = tiles.get(t); if (l) l.push(it); else tiles.set(t, [it]);
      }
      if (!tiles.size) continue;
      const geo = model(kind);
      const mat = toonMat({ vertexColors: true, env: true }), lineMat = outlineMat(ENV_LINE, 0.05);
      for (const list of tiles.values()) {
        const mesh = new THREE.InstancedMesh(geo, mat, list.length);
        mesh.castShadow = true;
        const line = new THREE.InstancedMesh(geo, lineMat, list.length);
        line.instanceMatrix = mesh.instanceMatrix;
        // Culling bounds: the items' spots, widened by a fallen lamp's length.
        const box = new THREE.Box3();
        for (const it of list) box.expandByPoint(this.v.set(it.x - 6, 0, it.y - 6)).expandByPoint(this.v.set(it.x + 6, 7, it.y + 6));
        mesh.boundingBox = line.boundingBox = box;
        mesh.boundingSphere = line.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
        mesh.add(line);
        this.lines.push(line);
        list.forEach((it, i) => { it.i = i; it.mesh = mesh; this.place(mesh, it); });
        this.meshes.push(mesh);
        this.group.add(mesh);
      }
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
      const mesh = it.mesh!;
      this.place(mesh, it);
      mesh.instanceMatrix.needsUpdate = true;
      onHit(it.x, it.y);
    }
  }

  dispose() {
    // Tiles of one kind share a geometry and materials; dispose each once.
    const seen = new Set<{ dispose(): void }>();
    const once = (x: { dispose(): void }) => { if (!seen.has(x)) { seen.add(x); x.dispose(); } };
    for (const m of this.meshes) { once(m.geometry); once(m.material as THREE.Material); m.dispose(); }
    for (const l of this.lines) { once(l.material as THREE.Material); l.dispose(); }
  }
}
