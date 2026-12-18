// Text chat (owner, 18 December 2026; BRIEF.md "Chat and social hub"): free text in the Space Tavern
// and on the clan home planets. Lines are cleaned and filtered by the server, which is the only
// side anyone has to trust; the client runs the same cleaning so the box shows what will be sent.

/** Printable text on one line, trimmed, at most `max` characters (code points). */
export function cleanChat(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return '';
  const flat = raw.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
  return Array.from(flat).slice(0, max).join('');
}

// Words masked with asterisks. A short starter list: the owner can extend it. Matched on whole
// words after folding case, common letter swaps (0→o, 1→i, 3→e, 4→a, 5→s, 7→t, @→a, $→s) and
// repeated letters, so "fuuuck" and "sh1t" are caught too.
const BLOCKED = [
  'fuck', 'fucker', 'fucking', 'motherfucker', 'shit', 'bullshit', 'cunt', 'bitch', 'bastard', 'asshole', 'dick', 'dickhead',
  'cock', 'pussy', 'wanker', 'twat', 'slut', 'whore', 'fag', 'faggot', 'nigger', 'nigga', 'retard', 'spic', 'chink', 'kike',
  'tranny', 'rape', 'rapist', 'kys',
];
const fold = (w: string): string => w.toLowerCase().replace(/[0134578@$]/g, (c) => ({ '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', '$': 's' })[c] ?? c).replace(/(.)\1+/g, '$1');
const BLOCKED_FOLDED = new Set(BLOCKED.map(fold));

/** The line with blocked words replaced by asterisks of the same length. */
export function filterChat(text: string): string {
  return text.replace(/[\p{L}\p{N}@$]+/gu, (w) => (BLOCKED_FOLDED.has(fold(w)) ? '*'.repeat(Array.from(w).length) : w));
}

/** One chat line as the server relays it. mid: the room's running line number (for reports). */
export interface ChatLine { mid: number; id: number; name: string; text: string; at: number }
