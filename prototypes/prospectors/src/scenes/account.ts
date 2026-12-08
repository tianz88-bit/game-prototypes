// Account (CLIENT_BRIEF "Screens"): handle change (first free, then gems; the cost is the server's),
// guest -> registered upgrade, sign in on this device, export save as JSON, logout, delete account.
// Text entry uses the browser's prompt(), so no DOM UI overlay is added.
import { NON_PROD_API, WIDTH } from '../env';
import type { Intent } from '../input/intents';
import { store } from '../net/store';
import type { Json } from '../net/store';
import { C } from '../ui/ui';
import { BOTTOM, ContentScene, TOP } from './content';

export class AccountScene extends ContentScene {
  // Unused: redraw() is overridden so a paused game system never locks a player out of
  // export or delete.
  protected readonly feature = 'dig';

  constructor() {
    super('account');
  }

  redraw(): void {
    // Always reachable, even when a game system is switched off.
    if (!this.ui) return;
    this.ui.clear();
    if (!store.state) return void this.ui.text(WIDTH / 2, 400, 'Loading…', 16, C.dim, [0.5, 0.5]);
    this.draw();
  }

  protected draw(): void {
    const ui = this.ui;
    const s = store.state!;
    let y = TOP();
    ui.text(16, y, 'Account', 18, C.text, [0, 0], true);
    y += 38;
    ui.panel(12, y, WIDTH - 24, 96, C.panel);
    ui.text(24, y + 14, s.account.handle ?? 'No handle', 17, C.text, [0, 0], true);
    ui.text(24, y + 40, s.account.registered ? `Signed in with ${s.account.auth_provider}` : 'Guest account: progress lives on this device until you save it', 12, C.dim, [0, 0], false, WIDTH - 180);
    ui.button('handle', WIDTH - 24 - 120, y + 14, 120, 40, 'Change name', { size: 13, sub: 'first change free' });
    y += 108;

    if (!s.account.registered) {
      ui.text(16, y, 'Save your progress', 14, C.text, [0, 0], true);
      y += 26;
      ui.button('upgrade:email', 16, y, WIDTH - 32, 46, 'Save with email', { fill: C.accent });
      y += 54;
      if (NON_PROD_API) {
        ui.button('upgrade:dev', 16, y, WIDTH - 32, 40, 'Save with test identity (staging)', { size: 13 });
        y += 48;
      }
      ui.button('upgrade:google', 16, y, (WIDTH - 40) / 2, 40, 'Google', { disabled: true, sub: 'not in this build', size: 13 });
      ui.button('upgrade:apple', 24 + (WIDTH - 40) / 2, y, (WIDTH - 40) / 2, 40, 'Apple', { disabled: true, sub: 'not in this build', size: 13 });
      y += 52;
    }
    ui.text(16, y, 'Other device', 14, C.text, [0, 0], true);
    y += 26;
    ui.button('login:email', 16, y, NON_PROD_API ? (WIDTH - 40) / 2 : WIDTH - 32, 40, 'Sign in with email', { size: 13 });
    if (NON_PROD_API) ui.button('login:dev', 24 + (WIDTH - 40) / 2, y, (WIDTH - 40) / 2, 40, 'Test identity', { size: 13 });
    y += 52;

    const by = BOTTOM() - 152;
    ui.button('export', 16, by, WIDTH - 32, 44, 'Export my save (JSON)', { size: 14 });
    ui.button('logout', 16, by + 52, (WIDTH - 40) / 2, 44, 'Log out', { size: 14 });
    ui.button('delete', 24 + (WIDTH - 40) / 2, by + 52, (WIDTH - 40) / 2, 44, 'Delete account', { fill: C.bad, size: 14 });
    ui.text(WIDTH / 2, by + 112, `Account ${s.account.account_id.slice(0, 8)}`, 10, C.dim, [0.5, 0]);
  }

  protected onIntent(i: Intent): void {
    if (i.kind !== 'primary' || !i.target) return;
    const t = i.target;
    if (t === 'handle') return void this.changeHandle();
    if (t === 'upgrade:email') return void this.email('upgrade');
    if (t === 'login:email') return void this.email('login');
    if (t === 'upgrade:dev') return void this.dev('upgrade');
    if (t === 'login:dev') return void this.dev('login');
    if (t === 'export') return void this.exportSave();
    if (t === 'logout') return this.logout();
    if (t === 'delete') return this.deleteAccount();
  }

  private async changeHandle(): Promise<void> {
    const handle = window.prompt('New name (the first change is free, later changes cost gems)', store.state?.account.handle ?? '');
    if (!handle) return;
    const r = await store.write<{ handle: string; cost_gems: number }>('/player/handle', { handle: handle.trim() });
    if (r) store.toast(r.cost_gems ? `Name changed for ${r.cost_gems} gems` : 'Name changed', 'good');
  }

  /** Switches this device to the session the server returned, then reloads state from it. */
  private async adopt(d: Json): Promise<void> {
    store.adoptSession(d);
    await store.fetchConfig().catch(() => undefined);
    await store.loadState().catch(() => undefined);
  }

  private async email(purpose: 'upgrade' | 'login'): Promise<void> {
    const email = window.prompt(purpose === 'upgrade' ? 'Email to save this account to' : 'Email of the account to sign in to');
    if (!email) return;
    const d = purpose === 'upgrade' ? await store.call('POST', '/auth/upgrade', { provider: 'email', email: email.trim() }) : await store.open('POST', '/auth/login', { provider: 'email', email: email.trim() });
    if (!d) return;
    // No email sender exists yet. Outside production the server returns the link token directly,
    // so the confirm step can be completed here; in production it answers with a clear error.
    if (typeof d.dev_link_token === 'string') {
      const c = await store.open('POST', '/auth/email/confirm', { token: d.dev_link_token, device_id: store.deviceId });
      if (!c) return;
      await this.adopt(c);
      store.toast(purpose === 'upgrade' ? 'Account saved' : 'Signed in', 'good');
    } else store.toast('Check your email for the sign-in link', 'info');
  }

  private async dev(purpose: 'upgrade' | 'login'): Promise<void> {
    const subject = window.prompt('Test identity (any text, staging only)');
    if (!subject) return;
    if (purpose === 'upgrade') {
      const d = await store.call('POST', '/auth/upgrade', { provider: 'dev', subject });
      if (!d) return;
      await store.loadState().catch(() => undefined);
      store.toast('Account saved', 'good');
    } else {
      const d = await store.open('POST', '/auth/login', { provider: 'dev', subject, device_id: store.deviceId });
      if (!d) return;
      await this.adopt(d);
      store.toast('Signed in', 'good');
    }
  }

  private async exportSave(): Promise<void> {
    const d = await store.call('GET', '/auth/export');
    if (!d) return;
    const blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `prospectors-save-${new Date(store.now()).toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    store.toast('Save exported', 'good');
  }

  private logout(): void {
    const guest = !store.state?.account.registered;
    this.confirm(
      'Log out?',
      guest ? ['This is a guest account. Without saving it first, you will not be able to get it back.'] : ['You can sign back in with the same identity.'],
      'Log out',
      () => void this.restart('/auth/logout'),
    );
  }

  private deleteAccount(): void {
    this.confirm('Delete account?', ['Your account, base and items are removed for good. This cannot be undone.'], 'Delete', () => void this.restart('/auth/delete'));
  }

  private async restart(path: string): Promise<void> {
    const r = await store.call('POST', path, {});
    if (!r) return;
    await store.signOutLocal();
    try {
      await store.boot();
      store.toast(path === '/auth/delete' ? 'Account deleted. Started a new guest.' : 'Logged out. Started a new guest.', 'info');
    } catch {
      store.toast('Offline: could not start a new session', 'error');
    }
  }
}
