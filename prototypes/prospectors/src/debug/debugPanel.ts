// Debug panel (Tweakpane, the one DOM exception). Staging tools appear only when the API base is
// staging or dev; tune.json values appear with ?debug=1 (CLAUDE.md "Tuning"). Production never
// shows staging tools, and the server refuses /staging/* there anyway.
import { Pane } from 'tweakpane';
import { mountTunePanelIfRequested } from 'dig-kit';
import { DEBUG, NON_PROD_API } from '../env';
import { store } from '../net/store';
import { tune, tuneDefaults } from '../tune';

async function staging(action: string, body: Record<string, unknown> = {}): Promise<void> {
  const r = await store.call('POST', `/staging/${action}`, body);
  if (!r) return;
  store.toast(`staging: ${action} ok`, 'good');
  await store.loadState().catch(() => undefined);
}

function addStaging(pane: Pane): void {
  const f = pane.addFolder({ title: 'Staging tools', expanded: false });
  const p = { handle: 'test_l5', item: 'potion_haste:haste', qty: 3, tokens: 20, pity: 0, hours: 12 };

  f.addBinding(p, 'handle', { options: { test_l1: 'test_l1', test_l5: 'test_l5', test_l10: 'test_l10', test_def_l1: 'test_def_l1', test_def_l5: 'test_def_l5', test_def_l10: 'test_def_l10', test_admin: 'test_admin' } });
  f.addButton({ title: 'Seed test accounts' }).on('click', async () => {
    if (await store.open('POST', '/staging/seed', {})) store.toast('Seeded test accounts', 'good');
  });
  f.addButton({ title: 'Log in as test account' }).on('click', async () => {
    const d = await store.open('POST', '/staging/login', { handle: p.handle, device_id: store.deviceId });
    if (!d) return;
    store.adoptSession(d);
    await store.fetchConfig().catch(() => undefined);
    await store.loadState().catch(() => undefined);
    store.toast(`Logged in as ${p.handle}`, 'good');
  });

  f.addBlade({ view: 'separator' });
  f.addButton({ title: 'Fast-forward all timers' }).on('click', async () => {
    for (const t of store.state?.timers ?? []) await store.call('POST', '/staging/fast-forward', { timer_id: t.timer_id });
    await store.loadState().catch(() => undefined);
    store.toast('Timers fast-forwarded', 'good');
  });
  f.addBinding(p, 'item', { options: { 'haste potion': 'potion_haste:haste', 'instant potion': 'potion_instant:instant', 'dispel potion': 'potion_dispel:dispel', gold: 'gold', gems: 'gems', scraps: 'scraps', hammer: 'tool:hammer', c4: 'tool:c4', guard: 'guard' } });
  f.addBinding(p, 'qty', { min: 1, max: 1000, step: 1 });
  f.addButton({ title: 'Grant item' }).on('click', () => void staging('grant', { item: p.item, qty: p.qty }));
  f.addBinding(p, 'tokens', { min: 0, max: 100, step: 1 });
  f.addBinding(p, 'pity', { min: 0, max: 100, step: 1 });
  f.addButton({ title: 'Set tokens / pity' }).on('click', () => void staging('tokens', { refresh_tokens: p.tokens, pity_score: p.pity }));
  f.addBinding(p, 'hours', { min: 1, max: 48, step: 1 });
  f.addButton({ title: 'Simulate time offline' }).on('click', () => void staging('offline', { hours: p.hours }));
  f.addButton({ title: 'Clear cooldowns' }).on('click', () => void staging('clear-cooldowns'));
  f.addButton({ title: 'Spawn raid target' }).on('click', () => void staging('spawn-target'));
  f.addButton({ title: 'Get raided now' }).on('click', () => void staging('raid-me'));
  f.addButton({ title: 'Reset my test account' }).on('click', () => void staging('reset'));
}

let host: HTMLDivElement | null = null;

/** Long press on the version stamp (staging/dev API only) shows or hides the staging tools. */
export function toggleStagingPanel(): void {
  if (host) host.style.display = host.style.display === 'none' ? 'block' : 'none';
}

export function mountDebugPanel(): void {
  if (DEBUG) {
    mountTunePanelIfRequested({ title: 'Prospectors', tune, defaults: tuneDefaults, extras: NON_PROD_API ? addStaging : undefined });
    return;
  }
  if (!NON_PROD_API) return;
  // Hidden until the tester long-presses the version stamp, so it never covers game controls.
  host = document.createElement('div');
  host.style.cssText = 'position:fixed;right:0;top:0;width:240px;z-index:10;display:none;';
  document.body.appendChild(host);
  addStaging(new Pane({ title: 'Prospectors', expanded: true, container: host }));
}
