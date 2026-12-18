// Quick chat (owner, 18 December 2026; BRIEF.md "Chat and social hub", phase 1): preset lines and
// emotes only, never free text, so nothing needs moderating. The client sends an index; the server
// checks it, rate-limits it (tune.json quickChat) and relays it to everyone in the room.

export const QUICK_LINES = [
  'Help!', 'Nice shot', 'Thanks', 'Sorry', 'Watch out', 'Attack!',
  'On my way', 'Follow me', 'Hot zone', 'Warping out', 'Retreat!', 'GG',
] as const;

/** Emotes, drawn as glyphs that every system font has. */
export const QUICK_EMOTES = ['☺', '☹', '♥', '★', '!', '?'] as const;

export const QUICK_COUNT = QUICK_LINES.length + QUICK_EMOTES.length;

/** The text for a quick-chat index, or null if there is no such entry. */
export function quickText(i: number): string | null {
  if (!Number.isInteger(i) || i < 0 || i >= QUICK_COUNT) return null;
  return i < QUICK_LINES.length ? QUICK_LINES[i] : QUICK_EMOTES[i - QUICK_LINES.length];
}

/** True for an emote (shown bigger, with no name in the bubble). */
export function isQuickEmote(i: number): boolean {
  return i >= QUICK_LINES.length && i < QUICK_COUNT;
}
