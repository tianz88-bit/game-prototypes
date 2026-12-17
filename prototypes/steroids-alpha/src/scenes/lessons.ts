import { leaveMenuScreen, menuScreenLeaving, revealMenuScreen } from '../render/menuTransition';
// Lesson list (owner, 6 December 2026): "Learn to fly" opens five short lessons. Finished ones are
// ticked; any lesson can be replayed on its own, Play all runs them in order, Back returns to the menu.
import Phaser from 'phaser';
import { logicalSize } from '../base';
import { goImmersive } from '../input/immersive';
import { intents } from '../input/intents';
import { loadSave } from '../save';
import { metal, metalPanel, panel, UI } from '../render/ui';
import { fitCamera, text, versionStamp } from './common';
import { play } from '../audio/sfx';
import { TUTORIAL } from '../../sim/planets';
import { guide, LESSONS } from '../tutorial/guide';

interface Button { id: string; x: number; y: number; w: number; h: number }

export class LessonsScene extends Phaser.Scene {
  private g!: Phaser.GameObjects.Graphics;
  private texts: Phaser.GameObjects.Text[] = [];
  private used = 0;
  /** Tap targets drawn this frame (read by tests). */
  buttons: Button[] = [];

  constructor() {
    super('lessons');
  }

  create(): void {
    revealMenuScreen(this);
    this.build();
    this.game.events.on('dpr', this.build, this);
    this.game.events.on('inputdevice', this.build, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.game.events.off('dpr', this.build, this); this.game.events.off('inputdevice', this.build, this); });
    intents.drainTaps();
  }

  private build(): void {
    this.children.getAll().forEach((c) => c.destroy());
    fitCamera(this);
    this.cameras.main.setBackgroundColor('#0a0d12');
    this.g = this.add.graphics();
    this.texts = [];
    versionStamp(this);
  }

  private label(x: number, y: number, s: string, size: number, colour = '#dfe8ff', ox = 0.5, oy = 0.5): Phaser.GameObjects.Text {
    let t = this.texts[this.used];
    if (!t) this.texts.push((t = text(this, 0, 0, '', size).setDepth(10)));
    this.used++;
    return t.setVisible(true).setText(s).setFontSize(size).setColor(colour).setOrigin(ox, oy).setPosition(x, y);
  }

  update(): void {
    if(menuScreenLeaving(this)){intents.drainTaps();return;}
    const { w, h } = logicalSize();
    const g = this.g;
    g.clear();
    this.used = 0;
    this.buttons = [];
    const small = h < 460 || w < 640;
    const pw = Math.min(560, w - 24), ph = Math.min(small ? 330 : 470, h - 16), left = (w - pw) / 2, top = (h - ph) / 2;
    metalPanel(g, left, top, pw, ph, 'standard');
    this.label(w / 2, top + (small ? 16 : 28), 'LEARN TO FLY', small ? 16 : 22, '#61f2c5');
    this.label(w / 2, top + (small ? 34 : 54), 'Choose a lesson or play all five.', small ? 10 : 12, metal.muted);
    const done = new Set(loadSave().lessonsDone ?? []);
    const rowH = small ? 38 : 54, rowW = pw - 32, rowTop = top + (small ? 48 : 78);
    LESSONS.forEach((l, i) => {
      const y = rowTop + i * (rowH + 4) + rowH / 2;
      metalPanel(g,w/2-rowW/2,y-rowH/2,rowW,rowH,'recess');
      this.label(left + 30, y, `${i + 1}`, small ? 14 : 18, '#e0e5e8', 0.5, 0.5);
      this.label(left + 48, y - (small ? 7 : 9), l.title, small ? 12 : 15, '#ffffff', 0, 0.5);
      this.label(left + 48, y + (small ? 8 : 11), l.blurb, small ? 10 : 12, metal.muted, 0, 0.5);
      this.label(left + pw - 30, y, done.has(i) ? '✓' : '▶', small ? 14 : 18, done.has(i) ? '#7dffc4' : '#d9f2fe', 0.5, 0.5);
      this.buttons.push({ id: `lesson${i}`, x: w / 2, y, w: rowW, h: rowH });
    });
    const by = top + ph - (small ? 22 : 32), bh = small ? 32 : 40;
    metalPanel(g,left+16,by-bh/2,110,bh);
    this.label(left + 71, by, 'BACK' + intents.label(' (Esc)', ' (B)'), small ? 12 : 13, '#ffffff');
    this.buttons.push({ id: 'back', x: left + 71, y: by, w: 110, h: bh });
    metalPanel(g,left+pw-156,by-bh/2,140,bh,'standard');
    g.fillStyle(0x00b583,.33).fillRect(left+pw-151,by-bh/2+4,130,bh-9);
    g.fillStyle(0x36edb4).fillRect(left+pw-145,by+bh/2-4,118,2);
    this.label(left + pw - 86, by, 'PLAY ALL', small ? 12 : 14, '#ffffff');
    this.buttons.push({ id: 'all', x: left + pw - 86, y: by, w: 140, h: bh });
    for (let i = this.used; i < this.texts.length; i++) this.texts[i].setVisible(false);
    this.handleInput();
  }

  private handleInput(): void {
    if (intents.consume('pause')) { leaveMenuScreen(this,()=>this.scene.start('menu')); return; }
    intents.setFocus(this.buttons);
    for (const t of intents.drainTaps()) {
      const b = this.buttons.find((b) => Math.abs(t.x - b.x) <= b.w / 2 && Math.abs(t.y - b.y) <= b.h / 2);
      if (!b) continue;
      play('tap');
      if (b.id === 'back') { leaveMenuScreen(this,()=>this.scene.start('menu')); return; }
      this.begin(b.id === 'all' ? 0 : Number(b.id.slice(6)), b.id === 'all');
      return;
    }
  }

  /** Start lesson i (Play all: from i onwards). */
  begin(i: number, sequence: boolean): void {
    goImmersive(intents.touch);
    guide.start(i, sequence);
    this.scene.start('flight', { planet: TUTORIAL });
  }
}
