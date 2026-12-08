// Soft grounding under static architecture (lighting pass, 8 Dec 2026): a faint dark rim that fades
// out from every building's footprint, standing in for baked ambient occlusion where walls meet the
// ground. It reads on Low graphics too, where there are no sun shadows, and stays light enough not
// to stack into a dark patch with them on High. One merged mesh, one draw call, no textures.
import * as THREE from 'three';
import { orientedRect, rectCorners, type Building, type Rect } from '../../sim/map';

/** How far the rim reaches past the footprint (m), its darkest opacity, and its height above the
 *  ground (just over the raised sidewalks, which top out at 0.138 m). */
const REACH = 2.4, DARK = 0.26, LIFT = 0.16;

export function groundingMesh(city: readonly Building[]): THREE.Mesh {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  for (const b of city) {
    if (b.kind !== 'building' || b.ruin) continue;
    const base = pos.length / 3;
    const ring = (r: Rect, a: number) => {
      for (const [x, y] of rectCorners(r)) {
        pos.push(x, LIFT, y);
        col.push(0.08, 0.07, 0.06, a);
      }
    };
    ring(b, DARK);
    ring(b.ang !== undefined
      ? orientedRect((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, 2 * (b.hw! + REACH), 2 * (b.hd! + REACH), b.ang)
      : { x0: b.x0 - REACH, y0: b.y0 - REACH, x1: b.x1 + REACH, y1: b.y1 + REACH }, 0);
    // Four trapezoids between the inner (dark) and outer (clear) rings (drawn double-sided).
    for (let i = 0; i < 4; i++) {
      const a = base + i, b2 = base + ((i + 1) % 4), c = base + 4 + ((i + 1) % 4), d = base + 4 + i;
      idx.push(a, c, b2, a, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, mat);
  mesh.renderOrder = 1;
  return mesh;
}
