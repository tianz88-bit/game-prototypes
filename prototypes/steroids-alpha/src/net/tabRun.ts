// One live run per browser (owner, 12 December 2026). Every tab of this game shares one save, so one
// bank account: two tabs flying at once were two ships banking into one account, and a hidden tab's
// ship flew on unattended. Now a tab that starts a flight first asks the other tabs whether one is
// already flying; if so it takes that run over with its resume token (same ship, same haul) and the
// server retires the old tab's socket (CLOSE.SUPERSEDED). The newest tab always plays: nothing here
// ever stops the player.
//
// Arena seats and the in-page tutorial are not shared: they are single-use or local.

const CHANNEL = 'steroids-alpha:run';
const tabId = Math.random().toString(36).slice(2) + Date.now().toString(36);

export interface SharedRun {
  planet: string;
  token: string;
}

let current: SharedRun | null = null;
let channel: BroadcastChannel | null | undefined;

function open(): BroadcastChannel | null {
  if (channel !== undefined) return channel;
  try {
    channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL);
  } catch {
    channel = null;
  }
  channel?.addEventListener('message', (e: MessageEvent) => {
    const m = e.data as { type?: string; from?: string } | null;
    if (m?.type === 'who' && m.from !== tabId && current) channel!.postMessage({ type: 'flying', to: m.from, planet: current.planet, token: current.token });
  });
  return channel;
}

/** This tab is flying a run that another tab may take over. */
export function announceRun(run: SharedRun): void {
  current = run;
  open();
}

/** This tab's run is over (destroyed, extracted, left, or taken over). */
export function endRun(token: string | null): void {
  if (current && (token === null || current.token === token)) current = null;
}

/** Ask the other tabs for a run in progress; resolves null when none answers within timeoutMs. */
export function findRun(timeoutMs = 250): Promise<SharedRun | null> {
  const c = open();
  if (!c) return Promise.resolve(null);
  return new Promise((resolve) => {
    const done = (run: SharedRun | null): void => {
      clearTimeout(timer);
      c.removeEventListener('message', onMessage);
      resolve(run);
    };
    const onMessage = (e: MessageEvent): void => {
      const m = e.data as { type?: string; to?: string; planet?: unknown; token?: unknown } | null;
      if (m?.type === 'flying' && m.to === tabId && typeof m.planet === 'string' && typeof m.token === 'string') done({ planet: m.planet, token: m.token });
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    c.addEventListener('message', onMessage);
    c.postMessage({ type: 'who', from: tabId });
  });
}
