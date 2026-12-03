// The macro map (BRIEF.md "Campaign"): a linear chain of 8 territories. Blue holds the west end,
// Red the east end, and the front sits between Blue's last territory and Red's first. Each round is
// fought on the two territories at the front; the winner takes the loser's territory and the front
// moves one step toward the loser. When one side holds all 8 the campaign is won, tallied, and the
// chain resets to 4-4.
import type { Side } from './map';

export const DISTRICTS = ['Harbor', 'Industrial', 'Old Town', 'Downtown', 'Civic Plaza', 'Riverside', 'Suburbs', 'Airfield'] as const;
export const TERRITORIES = DISTRICTS.length;
/** Cobalt Vanguard (side 1) holds 0..START_FRONT at the start; the first round is Downtown + Civic Plaza. */
export const START_FRONT = TERRITORIES / 2 - 1;

export interface Campaign {
  /** Cobalt Vanguard holds territories 0..front, Crimson Sentinel front+1..7. */
  front: number;
  /** Campaigns won per side. */
  tally: Record<Side, number>;
  /** Campaign number, starting at 1. */
  number: number;
}

export interface RoundResult {
  winner: Side;
  /** The territory the winner took. */
  taken: number;
  /** The winner now holds all 8: the campaign is over and the chain has reset. */
  campaignWon: boolean;
}

export function newCampaign(): Campaign {
  return { front: START_FRONT, tally: { 1: 0, 2: 0 }, number: 1 };
}

/** The two territories this round is fought over: [Blue's, Red's]. */
export function roundPair(c: Campaign): [number, number] {
  return [c.front, c.front + 1];
}

export function owner(c: Campaign, territory: number): Side {
  return territory <= c.front ? 1 : 2;
}

export function applyRound(c: Campaign, winner: Side): RoundResult {
  const taken = winner === 1 ? c.front + 1 : c.front;
  c.front += winner === 1 ? 1 : -1;
  const campaignWon = c.front >= TERRITORIES - 1 || c.front < 0;
  if (campaignWon) {
    c.tally[winner]++;
    c.number++;
    c.front = START_FRONT;
  }
  return { winner, taken, campaignWon };
}

/** A stored campaign, checked; anything malformed starts a fresh one. */
export function parseCampaign(raw: unknown): Campaign {
  const r = raw as Partial<Campaign> | null;
  if (!r || typeof r.front !== 'number' || r.front < 0 || r.front > TERRITORIES - 2 || !Number.isInteger(r.front)) return newCampaign();
  const t = (r.tally ?? {}) as Partial<Record<Side, number>>;
  return { front: r.front, tally: { 1: Math.max(0, Number(t[1]) || 0), 2: Math.max(0, Number(t[2]) || 0) }, number: Math.max(1, Number(r.number) || 1) };
}
