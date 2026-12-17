// Arena lobby (owner, 29 November 2026): pilots gather here before a 5v5 team deathmatch.
// Two team columns, a button to join the other side, the host's "fill with bots" checkbox, the
// countdown, and Leave. The server (server/src/arenaLobby.ts) decides everything; this screen only
// shows its state and sends the pilot's choices. When the match starts the server sends the match
// room and a one-use seat ticket, and this scene hands them to the flight scene.
import Phaser from 'phaser';
import { PROTOCOL_VERSION, CLOSE } from '../../sim/protocol';
import { TUNE } from '../../sim/tune';
import { logicalSize, serverOrigin } from '../base';
import { goImmersive } from '../input/immersive';
import { intents } from '../input/intents';
import { loadSave, pilotName } from '../save';
import { css, metal, metalPanel, panel, UI } from '../render/ui';
import { fitCamera, text, versionStamp } from './common';
import { play } from '../audio/sfx';

interface LobbyView { you: number; host: number; bots: boolean; size: number; pilots: { id: number; name: string; side: number }[]; left: number; starting: boolean; notice: string }
interface Button { id: string; x: number; y: number; w: number; h: number }

const SIDES = [
  { side: 1, name: 'CRIMSON', colour: 0xe0566a },
  { side: 2, name: 'AZURE', colour: 0x5aa8ff },
];

export class ArenaLobbyScene extends Phaser.Scene {
  private ws: WebSocket | null = null;
  private view: LobbyView | null = null;
  private state: 'connecting' | 'open' | 'closed' = 'connecting';
  private closeNote = '';
  private g!: Phaser.GameObjects.Graphics;
  private texts: Phaser.GameObjects.Text[] = [];
  private used = 0;
  private buttons: Button[] = [];
  /** Tonight's results (server GET /arena/results): the last match and the 24-hour leaderboard. */
  private results: { latest: { winner: number; kills_crimson: number; kills_azure: number; mvp: string }[]; leaders: { name: string; wins: number; kills: number; matches: number }[] } | null = null;

  constructor() {
    super('arena-lobby');
  }

  create(): void {
    this.view = null;
    this.state = 'connecting';
    this.closeNote = '';
    this.build();
    this.game.events.on('dpr', this.build, this);
    this.game.events.on('inputdevice', this.build, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off('dpr', this.build, this);
      this.game.events.off('inputdevice', this.build, this);
      this.disconnect();
    });
    this.connect();
    this.loadResults();
    intents.drainTaps();
  }

  private loadResults(): void {
    this.results = null;
    void fetch(`${serverOrigin().replace(/^ws/, 'http')}/arena/results`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && Array.isArray(j.latest) && Array.isArray(j.leaders)) this.results = j; }).catch(() => {});
  }

  private build(): void {
    this.children.getAll().forEach((c) => c.destroy());
    fitCamera(this);
    this.cameras.main.setBackgroundColor('#0a0d12');
    this.g = this.add.graphics();
    this.texts = [];
    versionStamp(this);
  }

  private connect(): void {
    const save = loadSave();
    const side = save.clan === 2 ? 2 : 1;
    const url = `${serverOrigin()}/arena/lobby?v=${PROTOCOL_VERSION}&name=${encodeURIComponent(pilotName())}&clan=${side}`;
    let ws: WebSocket;
    try { ws = new WebSocket(url); } catch { this.state = 'closed'; this.closeNote = 'Could not reach the Arena.'; return; }
    this.ws = ws;
    ws.addEventListener('open', () => { if (this.ws === ws) this.state = 'open'; });
    ws.addEventListener('message', (e) => {
      if (this.ws !== ws || typeof e.data !== 'string') return;
      let msg: { type?: string } & Record<string, unknown>;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.type === 'lobby') {
        const v = msg as unknown as LobbyView;
        // A tick each second of the last five before the match starts.
        if (v.left >= 1 && v.left <= 5 && v.left !== this.view?.left) play('beep');
        this.view = v;
      }
      if (msg.type === 'match') {
        const seat = { match: String(msg.match), ticket: String(msg.ticket), side: Number(msg.side) === 2 ? 2 : 1 };
        this.ws = null;
        try { ws.close(1000, 'to match'); } catch { /* closing */ }
        goImmersive(intents.touch);
        this.scene.start('flight', { planet: 'arena', ...seat });
      }
    });
    ws.addEventListener('close', (e) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.state = 'closed';
      this.closeNote = e.code === CLOSE.ROOM_FULL ? 'The Arena lobby is full (5v5).' : e.code === 409 || e.reason.includes('out of date') ? 'Game version mismatch: reload the page.' : 'Connection to the Arena lost.';
    });
  }

  private disconnect(): void {
    const ws = this.ws;
    this.ws = null;
    try { ws?.close(1000, 'left'); } catch { /* closing */ }
  }

  private send(msg: object): void {
    try { this.ws?.send(JSON.stringify(msg)); } catch { /* closing */ }
  }

  /** A text object from this frame's pool. */
  private label(x: number, y: number, s: string, size: number, colour = '#dfe8ff', ox = 0.5, oy = 0.5): Phaser.GameObjects.Text {
    let t = this.texts[this.used];
    if (!t) this.texts.push((t = text(this, 0, 0, '', size).setDepth(10)));
    this.used++;
    return t.setVisible(true).setText(s).setFontSize(size).setColor(colour).setOrigin(ox, oy).setPosition(x, y);
  }

  private button(id: string, x: number, y: number, w: number, h: number, label: string, accent: number, active = false, size = 13): void {
    panel(this.g, x - w / 2, y - h / 2, w, h, accent, active);
    this.label(x, y, label, size, '#ffffff');
    this.buttons.push({ id, x, y, w, h });
  }

  update(): void {
    const { w, h } = logicalSize();
    const g = this.g;
    g.clear();
    this.used = 0;
    this.buttons = [];
    const small = h < 460 || w < 640;
    const pw = Math.min(760, w - 24), ph = Math.min(560, h - 20), left = (w - pw) / 2, top = (h - ph) / 2;
    metalPanel(g, left, top, pw, ph, 'standard');
    const v = this.view, a = TUNE.arena;
    this.label(w / 2, top + (small ? 18 : 28), 'ARENA · TEAM DEATHMATCH', small ? 16 : 22, '#ffd98a');
    this.label(w / 2, top + (small ? 38 : 56), `${a.teamSize}v${a.teamSize} · most kills in ${Math.round(a.roundSeconds / 60)}:00 wins · minerals level you up · nothing banks`, small ? 10 : 12, metal.muted);
    // Bottom row: Leave, always available (never trap the pilot here).
    const bh = small ? 34 : 40, by = top + ph - bh / 2 - (small ? 8 : 14);
    this.button('leave', left + 70, by, 110, bh, 'LEAVE', UI.uiBorder);
    if (this.state !== 'open' || !v) {
      const note = this.state === 'connecting' ? 'Connecting to the Arena…' : `${this.closeNote}\nTap RETRY to try again.`;
      this.label(w / 2, h / 2, note, small ? 13 : 16, '#dfe8ff');
      if (this.state === 'closed') this.button('retry', left + pw - 70, by, 110, bh, 'RETRY', UI.uiAccent, true);
    } else this.drawLobby(v, w, h, left, top, pw, ph, small, by - bh / 2);
    for (let i = this.used; i < this.texts.length; i++) this.texts[i].setVisible(false);
    this.handleInput();
  }

  private drawLobby(v: LobbyView, w: number, _h: number, left: number, top: number, pw: number, _ph: number, small: boolean, bottom: number): void {
    const g = this.g, me = v.pilots.find((p) => p.id === v.you), host = v.host === v.you;
    const colTop = top + (small ? 50 : 78), rowH = small ? 19 : 30, gap = 16, colW = (pw - 40 - gap) / 2;
    SIDES.forEach((s, i) => {
      const x = left + 20 + i * (colW + gap), cx = x + colW / 2;
      const members = v.pilots.filter((p) => p.side === s.side);
      panel(g, x, colTop, colW, (small ? 22 : 30) + rowH * v.size + 8, s.colour, me?.side === s.side);
      this.label(cx, colTop + (small ? 11 : 15), `${s.name} · ${members.length}/${v.size}`, small ? 12 : 15, css(s.colour));
      for (let r = 0; r < v.size; r++) {
        const p = members[r], y = colTop + (small ? 22 : 30) + rowH * r + rowH / 2;
        const tag = p ? `${p.id === v.host ? '★ ' : ''}${p.name}${p.id === v.you ? '  (you)' : ''}` : 'open';
        this.label(x + 14, y, tag, small ? 11 : 13, p ? (p.id === v.you ? '#ffffff' : '#dfe8ff') : '#5f6b7a', 0, 0.5);
      }
      const yb = colTop + (small ? 22 : 30) + rowH * v.size + (small ? 22 : 30);
      if (me?.side === s.side) this.label(cx, yb, 'YOUR SIDE', small ? 11 : 13, css(s.colour));
      else if (members.length < v.size && !v.starting) this.button(`side${s.side}`, cx, yb, Math.min(200, colW - 20), small ? 28 : 34, `JOIN ${s.name}`, s.colour, false, small ? 11 : 13);
      else this.label(cx, yb, 'FULL', small ? 11 : 13, metal.muted);
    });
    // Host's choice: bots fill the empty seats on the smaller side.
    const rowY = colTop + (small ? 22 : 30) + rowH * v.size + (small ? 44 : 70);
    const boxX = left + 26, box = small ? 16 : 20;
    g.lineStyle(2, host ? metal.light : metal.seam, 1).strokeRect(boxX, rowY - box / 2, box, box);
    if (v.bots) { g.fillStyle(host ? 0x7dffb0 : 0x4e8a6a, 1).fillRect(boxX + 4, rowY - box / 2 + 4, box - 8, box - 8); }
    this.label(boxX + box + 10, rowY, host ? 'Fill empty seats with bots (you are the host)' : `Bots ${v.bots ? 'on' : 'off'} (the host ★ decides)`, small ? 11 : 13, host ? '#dfe8ff' : metal.muted, 0, 0.5);
    if (host && !v.starting) this.buttons.push({ id: 'bots', x: boxX + 150, y: rowY, w: 320, h: Math.max(34, box + 12) });
    // Countdown or what is missing.
    const status = v.starting ? 'Starting the match…' : v.left >= 0 ? `Match starts in ${v.left}s` : v.bots ? 'Waiting…' : 'Waiting: each side needs a pilot (or the host turns bots on)';
    const statusY = Math.min(bottom - (small ? 34 : 56), rowY + (small ? 26 : 40));
    this.label(w / 2, statusY, v.notice || status, small ? 13 : 17, v.left >= 0 && v.left <= 5 ? '#ff8a80' : '#ffd98a');
    // Tonight (last 24 hours): the latest result and the top pilots by wins, then kills.
    const res = this.results;
    if (res && (res.latest.length || res.leaders.length)) {
      const last = res.latest[0];
      const lastLine = last ? `Last match: ${last.winner === 1 ? 'Crimson won' : last.winner === 2 ? 'Azure won' : 'Draw'} ${last.kills_crimson}-${last.kills_azure}${last.mvp ? ` · MVP ${last.mvp}` : ''}` : '';
      const top = res.leaders.slice(0, small ? 3 : 5).map((p, i) => `${i + 1}. ${p.name} ${p.wins}W ${p.kills}K`).join('   ');
      this.label(w / 2, statusY + (small ? 17 : 28), lastLine, small ? 10 : 12, metal.muted);
      if (top) this.label(w / 2, statusY + (small ? 30 : 46), `TONIGHT  ${top}`, small ? 10 : 12, '#c9d6e2');
    }
  }

  private handleInput(): void {
    if (intents.consume('pause')) return this.leave();
    intents.setFocus(this.buttons);
    for (const t of intents.drainTaps()) {
      const b = this.buttons.find((b) => Math.abs(t.x - b.x) <= b.w / 2 && Math.abs(t.y - b.y) <= b.h / 2);
      if (!b) continue;
      play('tap');
      if (b.id === 'leave') return this.leave();
      if (b.id === 'retry') { this.state = 'connecting'; this.connect(); return; }
      if (b.id === 'side1' || b.id === 'side2') this.send({ type: 'side', side: b.id === 'side1' ? 1 : 2 });
      if (b.id === 'bots' && this.view) this.send({ type: 'bots', on: !this.view.bots });
    }
  }

  private leave(): void {
    this.disconnect();
    this.scene.start('menu');
  }
}
