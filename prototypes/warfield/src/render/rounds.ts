// Shared faceted flight meshes. Local +X is the flight direction, and x=0 is
// the projectile position. Profiles are in visual world units at gameplay zoom.
import * as THREE from 'three';
import type { WeaponKey } from '../../sim/tune';

type Round = Exclude<WeaponKey, 'mines' | 'smoke' | 'squaddrop'> | 'rifle' | 'javelin';
type Profile = [body: number, radius: number, tail: number, paint: string, exhaust: string, fin: number];
const profiles: Record<Round, Profile> = {
  cannon:     [2.1, .41, 2.0, '#d99444', '#f1a33d', 0],
  hmg:        [.90, .15, 1.9, '#ffdc94', '#bd7844', 0],
  autocannon: [1.4, .27, 1.6, '#e6a159', '#dd7242', 0],
  gunpod:     [1.1, .19, 2.8, '#ffeccc', '#d78e51', 0],
  aagun:      [1.1, .24, 2.2, '#f6db84', '#ca9442', 0],
  rockets:    [1.6, .32, 2.6, '#777e83', '#ff994a', .44],
  atm:        [2.1, .36, 2.2, '#696e65', '#ffba66', .57],
  aamissile:  [1.8, .24, 2.8, '#8b9baf', '#8bd1f0', .53],
  sam:        [2.4, .38, 3.2, '#728393', '#e8b876', .70],
  rifle:      [.55, .12, 1.4, '#ffe5b5', '#b7895b', 0],
  javelin:    [1.6, .31, 2.2, '#85826c', '#ffab62', .45],
};
const material = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide });
const geometries = new Map<Round, THREE.BufferGeometry>();

export function roundMesh(key: Round) {
  let geometry = geometries.get(key);
  if (!geometry) {
    const [length, radius, tail, paint, exhaust, fin] = profiles[key];
    const rings: [number, number, string][] = [
      [-length * .5 - tail, .015, exhaust], [-length * .53, radius * .72, '#fff2c9'],
      [-length * .5, radius, paint], [length * .22, radius, paint],
      [length * .31, radius * .88, '#fff3ca'], [length * .55, .015, '#fff7df'],
    ];
    const vertices: number[] = [], colors: number[] = [], indices: number[] = [];
    const tint = new THREE.Color();
    function vertex(x: number, y: number, z: number, color: string, light: number) {
      vertices.push(x, y, z);
      tint.set(color).multiplyScalar(light);
      colors.push(tint.r, tint.g, tint.b);
    }
    for (const [x,r,color] of rings) {
      for (let j = 0; j < 6; j++) {
        const a = j * Math.PI / 3;
        vertex(x, r * Math.cos(a), r * Math.sin(a), color, .82 + .18 * Math.cos(a));
      }
    }
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < 6; j++) {
        const a = 6 * i + j, b = 6 * i + (j + 1) % 6;
        indices.push(a, b, a + 6, b, b + 6, a + 6);
      }
    }
    if (fin) for (let j = 0; j < 4; j++) {
      const a = j * Math.PI / 2 + Math.PI / 4, start = vertices.length / 3;
      for (const [x,r] of [[.05 * length,radius],[-.55 * length,radius + fin],[-.42 * length,radius * .8]]) {
        vertex(x, r * Math.cos(a), r * Math.sin(a), '#58636b', 1);
      }
      indices.push(start, start + 1, start + 2);
    }
    geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometries.set(key, geometry);
  }
  return new THREE.Mesh(geometry, material);
}

/** Both instant infantry hit events use a short render-only travel interval. */
export function tracerFraction(age: number, javelin: boolean) {
  return Math.min(1, age / (javelin ? .16 : .065));
}
