import type Phaser from 'phaser';
import { drawFlatStation, STATION_REACH } from './station3d';

/** Canvas/WebGL1 marker at the same scale and heading as the 3D destination. */
export function drawTavernMapMarker(g: Phaser.GameObjects.Graphics, x: number, y: number, radius: number): void {
  drawFlatStation(g, x, y, radius * 1.32 / STATION_REACH, .5);
}
