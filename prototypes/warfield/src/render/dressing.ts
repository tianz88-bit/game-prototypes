// Render-only map dressing from codex's sheets that the flat ground decor does not already show from
// above: goal frames and lines on the Suburbs playing field (sheet 39), mooring bollards along the
// Harbor quay edges (sheet 18) and boats tied up in the Harbor basins and on the river (sheet 36).
// Nothing in the sim knows about these. All of it is one merged, vertex-coloured mesh.
import * as THREE from 'three';
import type { GameMap, Rect } from '../../sim/map';
import { makeRng } from '../../sim/rng';
import { build, type Part } from './kit';
import { WATER_Y } from './riverbanks';
import { rotXZ, unitGeo } from './kitGeo';
import { ENV_LINE, mergeParts, outlineMat, toonMat, type Part as MergePart } from './toon';

/** Ground decor colours the map uses for these areas (sim/map.ts). */
const QUAY = '#9a8f78', FIELD = '#86a86b';

export class DressingView {
  readonly group = new THREE.Group();
  private readonly out: MergePart[] = [];

  constructor(map: GameMap) {
    const rng = makeRng(map.districts[0] * 71 + map.districts[1] * 13 + 9);
    for (const d of map.decor) {
      const w = d.x1 - d.x0, h = d.y1 - d.y0;
      // The playing field: goals, touch lines and halfway line (the decor is the grass).
      if (d.color === FIELD && w > 20 && h > 15) {
        const parts = build('field', w, h, 2.4).filter((p) => p.label !== 'ground or deck').map((p) => ({ ...p, z: p.z - 0.7 * 2.4 + 0.15 }));
        this.add(parts, (d.x0 + d.x1) / 2, (d.y0 + d.y1) / 2, 0);
      }
      // Mooring bollards every 9 m along each quay edge that meets water.
      if (d.color === QUAY) for (const wr of map.water) this.bollards(d, wr);
    }
    // Boats tied up along the long edges of the bigger water areas.
    for (const wr of map.water) {
      const w = wr.x1 - wr.x0, h = wr.y1 - wr.y0;
      if (Math.min(w, h) < 8 || w * h < 300) continue;
      const alongX = w >= h, len = alongX ? w : h;
      const n = Math.min(3, Math.floor(len / 30));
      for (let i = 0; i < n; i++) {
        if (rng() < 0.35) continue;
        const v = rng() < 0.5 ? 0 : 1, L = v ? 6.1 : 5, u = (i + 0.5 + (rng() - 0.5) * 0.5) / n;
        const side = rng() < 0.5 ? 0 : 1;
        const cx = alongX ? wr.x0 + u * w : side ? wr.x1 - 1.6 : wr.x0 + 1.6;
        const cz = alongX ? (side ? wr.y1 - 1.6 : wr.y0 + 1.6) : wr.y0 + u * h;
        this.add(build('boat', L, 2, 1.4, v).map((p) => ({ ...p, z: p.z + WATER_Y - 0.1 })), cx, cz, alongX ? 0 : Math.PI / 2);
      }
    }
    if (!this.out.length) return;
    const geo = mergeParts(this.out);
    const mesh = new THREE.Mesh(geo, toonMat({ vertexColors: true, env: true }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.add(new THREE.Mesh(geo, outlineMat(ENV_LINE, 0.04)));
    this.group.add(mesh);
  }

  private bollards(q: Rect, w: Rect) {
    const touch = 0.6;
    const seg = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      for (let s = 4; s < len - 3; s += 9) {
        const u = s / len;
        this.add(build('bollard', 1.3, 1.3, 1), x0 + (x1 - x0) * u, z0 + (z1 - z0) * u, 0);
      }
    };
    const ox0 = Math.max(q.x0, w.x0), ox1 = Math.min(q.x1, w.x1), oz0 = Math.max(q.y0, w.y0), oz1 = Math.min(q.y1, w.y1);
    if (ox1 - ox0 > 6) {
      if (Math.abs(q.y1 - w.y0) < touch) seg(ox0, q.y1 - 1, ox1, q.y1 - 1);
      if (Math.abs(q.y0 - w.y1) < touch) seg(ox0, q.y0 + 1, ox1, q.y0 + 1);
    }
    if (oz1 - oz0 > 6) {
      if (Math.abs(q.x1 - w.x0) < touch) seg(q.x1 - 1, oz0, q.x1 - 1, oz1);
      if (Math.abs(q.x0 - w.x1) < touch) seg(q.x0 + 1, oz0, q.x0 + 1, oz1);
    }
  }

  private add(parts: Part[], cx: number, cz: number, yaw: number) {
    for (const p of parts) {
      const [x, y, z] = rotXZ(p.x, -p.y, yaw, p.z + p.h / 2);
      this.out.push({ g: unitGeo(p.t), c: p.c, p: [cx + x, y, cz + z], r: [0, yaw, 0], s: [p.w, p.h, p.d] });
    }
  }

  dispose() {
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
}
