// Automatic error reports (owner, 6 December 2026): an uncaught error or rejected promise in a
// player's browser is sent once to the server's /errors, so problems at a playtest are visible
// without anyone reporting them. No name, account or address: the build, the scene, a coarse
// platform label, the message and a trimmed stack. At most 8 distinct errors per page load.
import { serverOrigin } from '../base';
import { VERSION_STAMP } from '../version.generated';

const httpOrigin = (): string => serverOrigin().replace(/^ws/, 'http');

/** A coarse device and browser label, such as 'mobile safari'. Also sent with feedback. */
export function platform(): string {
  const ua = navigator.userAgent;
  const kind = /iPhone|iPad|Android|Mobi/i.test(ua) ? 'mobile' : 'desktop';
  const browser = /SamsungBrowser/.test(ua) ? 'samsung' : /Edg\//.test(ua) ? 'edge' : /Firefox\//.test(ua) ? 'firefox' : /Chrome\//.test(ua) ? 'chrome' : /Safari\//.test(ua) ? 'safari' : 'other';
  return `${kind} ${browser}`;
}

let sceneName: () => string = () => 'boot';
const sent = new Set<string>();
function report(message: string, stack: string): void {
  const key = message.slice(0, 160);
  if (!message || sent.size >= 8 || sent.has(key) || /ResizeObserver loop/.test(message)) return;
  sent.add(key);
  try {
    void fetch(`${httpOrigin()}/errors`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true, body: JSON.stringify({ message: message.slice(0, 300), stack: stack.slice(0, 1500), version: VERSION_STAMP, scene: sceneName(), platform: platform() }) }).catch(() => {});
  } catch {
    // Reporting never gets in the way of play.
  }
}

/** Report an error that was caught (so the game could go on); logged to the console once per message. */
export function reportError(e: unknown): void {
  const r = e as { message?: unknown; stack?: unknown } | undefined;
  const message = String(r?.message ?? e ?? 'error');
  if (!sent.has(message.slice(0, 160))) console.error(e);
  report(message, String(r?.stack ?? ''));
}

export function installErrorReporting(scene: () => string): void {
  sceneName = scene;
  addEventListener('error', (e) => report(e.message || String(e.error ?? 'error'), String(e.error?.stack ?? `${e.filename}:${e.lineno}:${e.colno}`)));
  addEventListener('unhandledrejection', (e) => {
    const r = e.reason as { message?: unknown; stack?: unknown } | undefined;
    report(String(r?.message ?? r ?? 'unhandled rejection'), String(r?.stack ?? ''));
  });
}
