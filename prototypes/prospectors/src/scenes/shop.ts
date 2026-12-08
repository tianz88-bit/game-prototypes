// Shop stub (CLIENT_BRIEF "Screens"): the server's daily rotation from GET /shop. In-game prices
// deduct on the server; cash items only appear when feature.monetisation is on (the server filters).
import { HEIGHT, WIDTH } from '../env';
import type { Intent } from '../input/intents';
import { store } from '../net/store';
import { C, CURRENCY_COLOR, formatDuration } from '../ui/ui';
import { ContentScene, TOP } from './content';

interface Offer {
  item_id: string;
  grant: { kind: 'item'; item_id: string; qty: number } | { kind: 'currency'; currency: string; amount: number } | { kind: 'guard'; strength: number; upkeep_cost: number };
  price: { currency: string; amount: number };
}

const ITEM_NAME: Record<string, string> = { haste: 'Haste potion', instant: 'Instant potion', dispel: 'Dispel potion' };

function offerName(o: Offer): string {
  const g = o.grant;
  if (g.kind === 'item') return `${g.qty > 1 ? `${g.qty}× ` : ''}${ITEM_NAME[g.item_id] ?? g.item_id}`;
  if (g.kind === 'currency') return `${g.amount} ${g.currency}`;
  return `Guard (strength ${g.strength})`;
}

function offerDetail(o: Offer): string {
  const g = o.grant;
  if (g.kind === 'guard') return `Upkeep ${g.upkeep_cost} gold per day`;
  if (g.kind === 'item' && g.item_id === 'haste') return 'Speeds up one timer';
  if (g.kind === 'item' && g.item_id === 'instant') return 'Finishes one timer now';
  if (g.kind === 'item' && g.item_id === 'dispel') return 'Removes raid damage from a tile';
  return '';
}

export class ShopScene extends ContentScene {
  protected readonly feature = 'shop';
  private offers: Offer[] = [];
  private refreshesAt = 0;
  private loaded = false;
  private fetching = false;
  private failed = false;

  constructor() {
    super('shop');
  }

  protected enter(): void {
    this.loaded = false;
    this.failed = false;
    void this.fetchData();
    this.time.addEvent({ delay: 1000, loop: true, callback: () => this.redraw() });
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
    if (!store.feature('shop').enabled) return;
    const d = await store.call('GET', '/shop');
    if (!d) return;
    this.offers = (d.offers ?? []) as Offer[];
    this.refreshesAt = Number(d.refreshes_at ?? 0);
    this.loaded = true;
    this.redraw();
  }

  protected draw(): void {
    if (!this.loaded && !this.fetching && !this.failed) void this.fetchData().then(() => (this.failed = !this.loaded));
    const ui = this.ui;
    const s = store.state!;
    let y = TOP();
    ui.text(16, y, 'Shop', 18, C.text, [0, 0], true);
    if (this.refreshesAt) ui.text(WIDTH - 16, y + 4, `New offers in ${formatDuration(this.refreshesAt - store.now())}`, 12, C.dim, [1, 0]);
    y += 36;
    if (!this.loaded) {
      ui.text(WIDTH / 2, HEIGHT / 2, 'Loading…', 15, C.dim, [0.5, 0.5]);
      return;
    }
    for (const o of this.offers) {
      const cash = o.price.currency === 'cash';
      const afford = cash || (s.currencies[o.price.currency] ?? 0) >= o.price.amount;
      ui.panel(12, y, WIDTH - 24, 74, C.panel);
      ui.text(24, y + 14, offerName(o), 15, C.text, [0, 0], true);
      ui.text(24, y + 38, offerDetail(o), 12, C.dim, [0, 0], false, WIDTH - 180);
      const label = cash ? `$${(o.price.amount / 100).toFixed(2)}` : `${o.price.amount} ${o.price.currency}`;
      ui.button(`buy:${o.item_id}`, WIDTH - 24 - 120, y + 14, 120, 46, label, { fill: afford ? (CURRENCY_COLOR[o.price.currency] ?? C.accent) : C.panelHi, sub: cash ? 'test purchase' : afford ? undefined : 'not enough', size: 14 });
      y += 82;
    }
    if (!this.offers.length) ui.text(WIDTH / 2, y + 40, 'Nothing for sale today', 14, C.dim, [0.5, 0]);
  }

  protected onIntent(i: Intent): void {
    if (i.kind !== 'primary' || !i.target?.startsWith('buy:')) return;
    void this.buy(i.target.slice(4));
  }

  private async buy(itemId: string): Promise<void> {
    const o = this.offers.find((q) => q.item_id === itemId);
    const r = await store.write('/shop/buy', { item_id: itemId });
    if (r) store.toast(`Bought ${o ? offerName(o) : itemId}`, 'good');
  }
}
