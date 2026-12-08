// Mail (CLIENT_BRIEF "Screens"): inbox list and read; the unread badge comes from meta.has_unread.
// Raid reports are structured data (attacker_handle, loot_lost, penalty tile_ids + ends_at,
// revenge_target_id) and are rendered field by field, never re-written as prose by the client.
import { HEIGHT, WIDTH } from '../env';
import type { Intent } from '../input/intents';
import { store } from '../net/store';
import type { MailItem } from '../net/types';
import { tune } from '../tune';
import { C, formatDuration } from '../ui/ui';
import { BOTTOM, ContentScene, TOP } from './content';
import { hud } from './hud';
import { setRaidTarget } from './raid';

interface Announcement {
  id: string;
  title: string;
  body: string;
}

interface RaidReport {
  attacker_handle?: string;
  loot_lost?: Record<string, number>;
  penalty?: { tile_ids?: string[]; ends_at?: number | null };
  revenge_target_id?: string;
  raid_id?: string;
}

const ROW_H = 58;

/** System mail carries a template id; the text for each template lives here. */
const TEMPLATES: Record<string, { title: string; body: string }> = {
  welcome: { title: 'Welcome, Prospector', body: 'Roll the dice to dig, collect the treasure you uncover, and build up your base. Your base keeps producing while you are away.' },
};

function templ(m: MailItem): { title?: string; body?: string } {
  const p = m.payload as { template?: string; title?: string; body?: string };
  return (p.template && TEMPLATES[p.template]) || p;
}

export class MailScene extends ContentScene {
  protected readonly feature = 'mail';
  private mail: MailItem[] = [];
  private announcements: Announcement[] = [];
  private loaded = false;
  private fetching = false;
  private failed = false;
  private open: MailItem | null = null;
  private page = 0;

  constructor() {
    super('mail');
  }

  protected enter(): void {
    this.loaded = false;
    this.failed = false;
    this.open = null;
    this.page = 0;
    void this.fetchData();
    // Light polling while the inbox is open, at the server's poll_seconds.
    this.time.addEvent({ delay: tune.net.mailPollSeconds * 1000, loop: true, callback: () => void this.fetchData() });
  }

  private async fetchData(): Promise<void> {
    if (this.fetching) return;
    this.fetching = true;
    try {
      await this.fetchDataInner();
    } finally {
      this.fetching = false;
    }
  }

  private async fetchDataInner(): Promise<void> {
    if (!store.feature('mail').enabled) return;
    const d = await store.call('GET', '/mail');
    if (!d) return;
    this.mail = (d.mail ?? []) as MailItem[];
    this.announcements = (d.announcements ?? []) as Announcement[];
    this.loaded = true;
    this.redraw();
  }

  private perPage(): number {
    return Math.max(1, Math.floor((BOTTOM() - TOP() - 90) / ROW_H));
  }

  protected draw(): void {
    if (!this.loaded && !this.fetching && !this.failed) void this.fetchData().then(() => (this.failed = !this.loaded));
    if (this.open) return this.drawOpen(this.open);
    const ui = this.ui;
    let y = TOP();
    ui.text(16, y, 'Mail', 18, C.text, [0, 0], true);
    ui.button('refresh', WIDTH - 16 - 84, y - 4, 84, 30, 'Refresh', { size: 12 });
    y += 36;
    if (!this.loaded) {
      ui.text(WIDTH / 2, HEIGHT / 2, 'Loading…', 15, C.dim, [0.5, 0.5]);
      return;
    }
    for (const a of this.announcements.slice(0, 2)) {
      ui.panel(12, y, WIDTH - 24, 50, C.blue, 0.25);
      ui.text(24, y + 8, a.title, 13, C.text, [0, 0], true);
      ui.text(24, y + 27, a.body, 11, C.dim, [0, 0], false, WIDTH - 48);
      y += 56;
    }
    if (!this.mail.length) {
      ui.text(WIDTH / 2, y + 60, 'No mail yet', 14, C.dim, [0.5, 0]);
      return;
    }
    const per = this.perPage();
    const pages = Math.ceil(this.mail.length / per);
    this.page = Math.min(this.page, pages - 1);
    const now = store.now();
    for (const m of this.mail.slice(this.page * per, this.page * per + per)) {
      const unread = !m.read_at;
      ui.panel(12, y, WIDTH - 24, ROW_H - 6, unread ? C.panelHi : C.panel);
      if (unread) {
        const g = ui.add(this.add.graphics());
        g.fillStyle(C.bad, 1);
        g.fillCircle(26, y + ROW_H / 2 - 3, 5);
      }
      ui.text(40, y + 9, this.title(m), 14, C.text, [0, 0], unread);
      ui.text(40, y + 30, this.summary(m), 11, C.dim, [0, 0], false, WIDTH - 140);
      ui.text(WIDTH - 24, y + 10, `${formatDuration(now - m.created_at)} ago`, 10, C.dim, [1, 0]);
      ui.zone(`mail:${m.mail_id}`, 12, y, WIDTH - 24, ROW_H - 6);
      y += ROW_H;
    }
    if (pages > 1) {
      const by = BOTTOM() - 36;
      ui.button('page:prev', 16, by, 90, 32, 'Newer', { disabled: this.page === 0, size: 12 });
      ui.text(WIDTH / 2, by + 16, `${this.page + 1} / ${pages}`, 12, C.dim, [0.5, 0.5]);
      ui.button('page:next', WIDTH - 106, by, 90, 32, 'Older', { disabled: this.page >= pages - 1, size: 12 });
    }
  }

  private title(m: MailItem): string {
    if (m.kind === 'raid_report') return `Raided by ${(m.payload as RaidReport).attacker_handle ?? 'someone'}`;
    const p = templ(m);
    return p.title ?? (m.kind === 'reward' ? 'Reward' : 'Message');
  }

  private summary(m: MailItem): string {
    if (m.kind === 'raid_report') {
      const r = m.payload as RaidReport;
      const lost = Object.entries(r.loot_lost ?? {});
      return lost.length ? `Lost ${lost.map(([c, v]) => `${v} ${c}`).join(', ')}` : 'Nothing lost';
    }
    return templ(m).body ?? '';
  }

  private drawOpen(m: MailItem): void {
    const ui = this.ui;
    let y = TOP();
    ui.button('back', 12, y - 4, 70, 30, 'Back', { size: 12 });
    y += 40;
    ui.panel(12, y, WIDTH - 24, BOTTOM() - y, C.panel);
    ui.text(24, y + 14, this.title(m), 17, C.text, [0, 0], true, WIDTH - 48);
    y += 50;
    if (m.kind !== 'raid_report') {
      ui.text(24, y, templ(m).body ?? '', 13, C.text, [0, 0], false, WIDTH - 48);
      return;
    }
    const r = m.payload as RaidReport;
    const row = (label: string, value: string): void => {
      ui.text(24, y, label, 12, C.dim);
      const t = ui.text(130, y, value, 13, C.text, [0, 0], true, WIDTH - 160);
      y += Math.max(26, t.height + 10);
    };
    row('Attacker', r.attacker_handle ?? '-');
    const lost = Object.entries(r.loot_lost ?? {});
    row('Loot lost', lost.length ? lost.map(([c, v]) => `${v} ${c}`).join(', ') : 'none');
    const tiles = r.penalty?.tile_ids ?? [];
    const tileNames = tiles.map((id) => {
      const t = store.state?.tiles.find((q) => q.tile_id === id);
      return t ? `${t.type} (${t.x},${t.y})` : 'removed tile';
    });
    row('Tiles hit', tileNames.length ? tileNames.join(', ') : 'none');
    const ends = r.penalty?.ends_at;
    if (ends) row('Slowed until', ends > store.now() ? `${formatDuration(ends - store.now())} from now` : 'recovered');
    y += 10;
    if (r.revenge_target_id) {
      const on = store.feature('raiding').enabled;
      ui.button('revenge', 24, y, WIDTH - 48, 48, 'Revenge', { fill: on ? C.bad : C.disabled, disabled: !on, sub: on ? `raid ${r.attacker_handle ?? 'them'} back` : store.feature('raiding').disabled_message });
    }
  }

  protected onIntent(i: Intent): void {
    if (i.kind === 'pause' && this.open) {
      this.open = null;
      return this.redraw();
    }
    if (i.kind !== 'primary' || !i.target) return;
    const t = i.target;
    if (t === 'refresh') return void this.fetchData();
    if (t === 'back') {
      this.open = null;
      return this.redraw();
    }
    if (t === 'page:prev' || t === 'page:next') {
      this.page += t === 'page:next' ? 1 : -1;
      return this.redraw();
    }
    if (t.startsWith('mail:')) {
      const m = this.mail.find((q) => q.mail_id === t.slice(5));
      if (!m) return;
      this.open = m;
      if (!m.read_at) {
        m.read_at = store.now();
        void store.call('POST', '/mail/read', { mail_id: m.mail_id });
      }
      return this.redraw();
    }
    if (t === 'revenge' && this.open) {
      const r = this.open.payload as RaidReport;
      if (r.revenge_target_id) {
        setRaidTarget({ defender_id: r.revenge_target_id, handle: r.attacker_handle ?? 'attacker' });
        hud(this).go('raid');
      }
    }
  }
}
