import { creditMark } from './credits';
// End-of-run results (owner, 13 December 2026; approved mockup): a post-match screen in the spirit of
// Battlefield and Overwatch. A banner (EXTRACTED or DESTROYED), five stat cards that count up one after
// another with BEST badges for records, the banked credits rolling up, a bar toward the next unlock,
// then PLAY AGAIN / DROP IN AGAIN and HANGAR. Display only: Flight owns the choice and the scene change.
import { metalPanel } from './ui';
import type Phaser from 'phaser';
import { text } from '../scenes/common';
import { clientTune } from '../clientTune';

export interface RunStat {
  label: string;
  value: number;
  /** How the value is written (count-up shows the partial value through this). */
  format: (n: number) => string;
  sub: string;
  best?: boolean;
  lost?: boolean;
}

export interface RunSummary {
  extracted: boolean;
  kicker: string;
  place: string;
  stats: RunStat[];
  /** Credits before and after this run, once the bank has answered (null while waiting). */
  credits: { from: number; to: number } | null;
  /** Shown instead of the credits while they are not known. */
  creditsNote: string;
  /** The cheapest unlock not owned; null when everything is owned, undefined while unknown. */
  next?: { name: string; price: number } | null;
  primary: string;
  primaryKey: string;
  /** Key shown on the back button (keyboard Esc, gamepad B). */
  backKey?: string;
  /** Save status beside the banked credits (owner, 18 December 2026: show when the game is saved). */
  saved?: { text: string; ok: boolean };
}

export interface ResultsButton { id: 'respawn' | 'menu'; x: number; y: number; w: number; h: number }

/** Where everything sits: a column on the right on desktop, most of the width on phones. */
export function runResultsLayout(w: number, h: number, touch: boolean) {
  const compact = touch || h < 520;
  const width = Math.min(compact ? w - 32 : 640, Math.max(300, (compact ? .9 : .6) * w));
  const x = compact ? (w - width) / 2 : w - width - Math.max(24, w * .05);
  const banner = compact ? 30 : 52, cardH = compact ? 62 : 104, rowH = compact ? 56 : 90, btnH = compact ? 40 : 56, gap = compact ? 8 : 14;
  const total = 14 + banner + 14 + cardH + gap + rowH + gap + btnH;
  const top = Math.max(10, (h - total) / 2);
  const cardsY = top + 14 + banner + 16, rowY = cardsY + cardH + gap, btnY = rowY + rowH + gap;
  const cardW = (width - 4 * (compact ? 6 : 10)) / 5, cardGap = compact ? 6 : 10;
  const unlockW = Math.min(compact ? 150 : 190, width * .3);
  const btnW = (width - gap) / 2;
  return {
    compact, x, width, top, banner, cardsY, cardH, cardW, cardGap, rowY, rowH, unlockW, btnY, btnH,
    buttons: [
      { id: 'respawn' as const, x: x + btnW / 2, y: btnY + btnH / 2, w: btnW, h: btnH },
      { id: 'menu' as const, x: x + btnW + gap + btnW / 2, y: btnY + btnH / 2, w: btnW, h: btnH },
    ],
  };
}

const CYAN = 0x71dcfc, ICE = '#c5f6ff', RED = 0xff6a55, EDGE = 0x2b3a49, MUTED = '#8fa2b8';

export class RunResults {
  private texts: Phaser.GameObjects.Text[] = [];
  private shownAt = 0;
  private creditsAt = -1;
  constructor(private scene: Phaser.Scene) {}

  private t(i: number, size: number, colour = '#e8f0ff'): Phaser.GameObjects.Text {
    while (this.texts.length <= i) this.texts.push(text(this.scene, 0, 0, '', 12).setDepth(962).setVisible(false));
    return this.texts[i].setVisible(true).setFontStyle(size>=13?'bold':'normal').setFontSize(size).setColor(colour).setOrigin(0, 0).setAlpha(1).setLetterSpacing(0).setStroke('#000000', 0).setWordWrapWidth(0);
  }

  /** Draws the screen; returns the buttons once they can be pressed. */
  draw(g: Phaser.GameObjects.Graphics, s: RunSummary, w: number, h: number, touch: boolean, now: number): ResultsButton[] {
    if (!this.shownAt) this.shownAt = now;
    this.texts.forEach((t) => t.setVisible(false));
    const L = runResultsLayout(w, h, touch), age = now - this.shownAt, r = clientTune.render;
    const accent = s.extracted ? CYAN : RED;
    // Dim the world behind, strongest under the column.
    g.fillStyle(0x050b15, .55).fillRect(0, 0, w, h);
    if (!L.compact) g.fillStyle(0x050b15, .35).fillRect(L.x - 40, 0, w - L.x + 40, h);
    const intro = Math.min(1, age / 260), slide = (1 - intro) * 24;
    let i = 0;
    this.t(i++, L.compact ? 9 : 12, MUTED).setText(s.kicker.toUpperCase().split('').join(' ')).setPosition(L.x + slide, L.top).setAlpha(intro);
    const title = this.t(i++, L.banner, s.extracted ? ICE : '#ff6a55').setText(s.extracted ? 'EXTRACTED' : 'DESTROYED').setPosition(L.x + slide, L.top + 12).setAlpha(intro);
    title.setStroke(s.extracted ? '#093556' : '#4a1510', 2);
    this.t(i++, L.compact ? 10 : 14, MUTED).setText(s.place).setPosition(L.x + title.width + 14 + slide, L.top + 12 + L.banner * .55).setAlpha(intro);
    g.fillStyle(accent, .9 * intro).fillRect(L.x, L.top + 14 + L.banner + 4, L.width * intro, 2);
    // Stat cards: each counts up in turn.
    const per = r.resultsCardMs;
    s.stats.forEach((st, k) => {
      const cx = L.x + k * (L.cardW + L.cardGap), cy = L.cardsY, start = 300 + k * per, p = Math.max(0, Math.min(1, (age - start) / (per * 1.4)));
      const on = age >= start, done = p >= 1, hot = !!st.best && done;
      g.fillStyle(0x111b27, on ? .95 : .4).fillRoundedRect(cx, cy, L.cardW, L.cardH, 5);
      g.lineStyle(hot ? 2 : 1, hot ? CYAN : EDGE, on ? 1 : .4).strokeRoundedRect(cx, cy, L.cardW, L.cardH, 5);
      if (!on) return;
      this.t(i++, L.compact ? 8 : 10, MUTED).setText(st.label.toUpperCase()).setPosition(cx + 8, cy + 8).setWordWrapWidth(L.cardW - 14, true);
      const ease = 1 - Math.pow(1 - p, 3);
      this.t(i++, L.compact ? 18 : 30, st.lost ? '#ff6a55' : hot ? ICE : '#e8f0ff').setText(st.format(st.value * ease)).setPosition(cx + 8, cy + (L.compact ? 26 : 44));
      if (!L.compact) this.t(i++, 11, MUTED).setText(st.sub).setPosition(cx + 8, cy + 78).setWordWrapWidth(L.cardW - 14, true);
      if (hot) {
        const bw = L.compact ? 34 : 44, bh = L.compact ? 12 : 16, bx = cx + L.cardW - bw - 6, by = cy - bh / 2;
        g.fillStyle(CYAN, 1).fillRoundedRect(bx, by, bw, bh, bh / 2);
        this.t(i++, L.compact ? 7 : 9, '#0c1c29').setText('BEST').setOrigin(.5, .5).setPosition(bx + bw / 2, by + bh / 2);
      }
    });
    // Credits roll, then the bar toward the next unlock fills.
    const cardsDone = 300 + s.stats.length * per + per * .4;
    const rowW = L.width - L.unlockW - 10, ry = L.rowY;
    g.fillStyle(0x101823, .95).fillRoundedRect(L.x, ry, rowW, L.rowH, 5);
    g.lineStyle(1, EDGE, 1).strokeRoundedRect(L.x, ry, rowW, L.rowH, 5);
    creditMark(g,L.x+(L.compact?17:22),ry+(L.compact?14:23),L.compact?16:23);
    const bankLabel = this.t(i++, L.compact ? 8 : 11, '#92e9db').setText(L.compact?'BANKED':'BANKED CREDITS').setPosition(L.x + (L.compact?28:38), ry + (L.compact ? 8 : 16));
    if (s.saved) this.t(i++, L.compact ? 8 : 11, s.saved.ok ? '#7dff9a' : MUTED).setText(s.saved.text).setPosition(bankLabel.x + bankLabel.width + 8, bankLabel.y);
    if (s.credits && age >= cardsDone && this.creditsAt < 0) this.creditsAt = now;
    const roll = this.creditsAt < 0 ? 0 : Math.min(1, (now - this.creditsAt) / r.resultsCreditsMs), rollE = 1 - Math.pow(1 - roll, 3);
    const shown = s.credits ? Math.round(s.credits.from + (s.credits.to - s.credits.from) * rollE) : null;
    const gained = s.credits ? s.credits.to - s.credits.from : 0;
    if (shown === null) this.t(i++, L.compact ? 11 : 14, MUTED).setText(s.creditsNote).setOrigin(1, 0).setPosition(L.x + rowW - 12, ry + (L.compact ? 6 : 12));
    else {
      const num = this.t(i++, L.compact ? 18 : 28, ICE).setText(shown.toLocaleString('en-US')).setOrigin(1, 0);
      const delta = gained > 0 && roll > 0 ? this.t(i++, L.compact ? 11 : 15, '#7dff9a').setText(`+${gained}`).setOrigin(1, 0) : null;
      const right = L.x + rowW - 12;
      delta?.setPosition(right, ry + (L.compact ? 10 : 18));
      num.setPosition(right - (delta ? delta.width + 8 : 0), ry + (L.compact ? 4 : 8));
    }
    if (s.next) {
      const have = shown ?? s.credits?.from ?? 0, from = s.credits?.from ?? have;
      const barY = ry + L.rowH - (L.compact ? 14 : 20), barW = rowW - 24;
      this.t(i++, L.compact ? 9 : 12, MUTED).setText(`Toward ${s.next.name}`).setPosition(L.x + 12, barY - (L.compact ? 16 : 22));
      this.t(i++, L.compact ? 9 : 12, MUTED).setText(`${Math.min(have, s.next.price).toLocaleString('en-US')} / ${s.next.price.toLocaleString('en-US')}`).setOrigin(1, 0).setPosition(L.x + 12 + barW, barY - (L.compact ? 16 : 22));
      g.fillStyle(0x0a1018, 1).fillRoundedRect(L.x + 12, barY, barW, L.compact ? 6 : 9, 4);
      const f0 = Math.min(1, from / s.next.price), f1 = Math.min(1, have / s.next.price);
      g.fillStyle(0x276187, 1).fillRect(L.x + 12, barY, barW * f0, L.compact ? 6 : 9);
      if (f1 > f0) g.fillStyle(0x99f2ff, 1).fillRect(L.x + 12 + barW * f0, barY, barW * (f1 - f0), L.compact ? 6 : 9);
    }
    // Next unlock card: lights up once the credits reach it.
    const ux = L.x + rowW + 10, ready = !!s.next && (shown ?? 0) >= s.next.price;
    g.fillStyle(ready ? 0x16384a : 0x101823, .95).fillRoundedRect(ux, ry, L.unlockW, L.rowH, 5);
    g.lineStyle(1, ready ? CYAN : EDGE, 1).strokeRoundedRect(ux, ry, L.unlockW, L.rowH, 5);
    this.t(i++, L.compact ? 8 : 10, ready ? '#8fedff' : MUTED).setText(ready ? 'UNLOCK AVAILABLE' : 'NEXT UNLOCK').setPosition(ux + 10, ry + (L.compact ? 8 : 14));
    if (s.next) {
      this.t(i++, L.compact ? 13 : 18, '#e8f0ff').setText(s.next.name).setPosition(ux + 10, ry + (L.compact ? 22 : 34));
      const left = Math.max(0, s.next.price - (shown ?? s.credits?.from ?? 0));
      this.t(i++, L.compact ? 9 : 11, '#a8d4e5').setText(ready ? 'Buy it in the Hangar' : `${left.toLocaleString('en-US')} credits to go`).setPosition(ux + 10, ry + (L.compact ? 40 : 60));
    } else this.t(i++, L.compact ? 11 : 14, s.next === null ? '#e8f0ff' : MUTED).setText(s.next === null ? 'Everything owned' : '—').setPosition(ux + 10, ry + (L.compact ? 24 : 38));
    // Buttons once the cards have played (presses before that are ignored by Flight).
    const btnReady = age >= Math.min(cardsDone, 1400);
    if (!btnReady) return [];
    for (const b of L.buttons) {
      // After a defeat the Hangar is a real choice too (owner, 18 December 2026): a grey button read as
      // disabled and sent pilots straight back in, so it is lit like an active button.
      const primary = b.id === 'respawn', lit = !primary && !s.extracted, bx = b.x - b.w / 2, by = b.y - b.h / 2;
      metalPanel(g,bx,by,b.w,b.h,primary?'primary':lit?'selected':'standard');
      const label = this.t(i++, L.compact ? 13 : 16, primary || lit ? '#e7fdff' : '#d5e4f1').setText(primary ? s.primary : 'HANGAR').setOrigin(.5, .5).setPosition(b.x, b.y - (touch ? 0 : L.compact ? 5 : 8));
      label.setLetterSpacing(1);
      if (!touch) this.t(i++, L.compact ? 8 : 10, primary || lit ? '#a2eaf9' : MUTED).setText(primary ? s.primaryKey : s.backKey ?? 'Esc').setOrigin(.5, .5).setPosition(b.x, b.y + (L.compact ? 9 : 13));
    }
    return L.buttons;
  }

  destroy(): void {
    this.texts.forEach((t) => t.destroy());
    this.texts = [];
  }
}

/** Records from earlier runs (newest first), to mark this run's bests. */
export function runBests(runs: readonly { outcome: string; salvage: number; kills: number; seconds: number; level?: number; rank?: number }[]) {
  const ex = runs.filter((r) => r.outcome === 'extracted');
  return {
    minerals: Math.max(0, ...ex.map((r) => r.salvage)),
    kills: Math.max(0, ...runs.map((r) => r.kills)),
    level: Math.max(0, ...runs.map((r) => r.level ?? 0)),
    rank: Math.min(Infinity, ...runs.map((r) => r.rank ?? Infinity)),
    seconds: Math.max(0, ...runs.map((r) => r.seconds)),
    any: runs.length > 0,
  };
}
