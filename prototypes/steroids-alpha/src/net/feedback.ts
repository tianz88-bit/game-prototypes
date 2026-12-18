// Sends one player feedback note to the Worker's /feedback (owner, 18 December 2026). The owner reads
// the notes at /manage/feedback. What goes with the text: the pilot name, build, scene, planet, input
// device, a coarse platform label, the screen size and the frame rate. No account details.
import { DPR, logicalSize, serverOrigin } from '../base';
import { VERSION_STAMP } from '../version.generated';
import { loadSave } from '../save';
import { intents } from '../input/intents';
import { quality } from '../render/quality';
import { platform } from './errorReport';

export type FeedbackKind = 'bug' | 'idea' | 'other';
export const FEEDBACK_MAX = 1000;
const httpOrigin = (): string => serverOrigin().replace(/^ws/, 'http');

export async function sendFeedback(kind: FeedbackKind, message: string, where: { scene: string; planet?: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  const { w, h } = logicalSize();
  const body = {
    kind, message: message.trim().slice(0, FEEDBACK_MAX), pilot: loadSave().name ?? '', version: VERSION_STAMP,
    scene: where.scene, planet: where.planet ?? '', device: intents.device, platform: platform(),
    screen: `${Math.round(w)}x${Math.round(h)}@${DPR}`, fps: quality.stats().fps,
  };
  try {
    const r = await fetch(`${httpOrigin()}/feedback`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (r.ok) return { ok: true };
    let error = 'Could not send. Try again in a moment.';
    try { const j = await r.json() as { error?: string }; if (j.error) error = j.error.charAt(0).toUpperCase() + j.error.slice(1) + '.'; } catch { /* keep the default */ }
    return { ok: false, error };
  } catch {
    return { ok: false, error: 'No connection. Try again in a moment.' };
  }
}
