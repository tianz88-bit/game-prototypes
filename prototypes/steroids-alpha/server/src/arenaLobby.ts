// Arena lobby (owner, 29 November 2026): pilots gather here before a 5v5 team deathmatch.
// Each pilot picks a side (Crimson or Azure, arena.teamSize each). The first pilot in is the host and
// decides whether bots fill empty seats. The countdown (arena.lobbyCountdownSeconds) runs while a
// match can start: one pilot on each side, or any pilot when bots are on; a full lobby starts after
// arena.fullLobbySeconds. At zero the sides are balanced (the latest joiners move until the gap is at
// most one), a fresh match room is created, and every pilot gets its address and a one-use seat ticket.
import { CLOSE, cleanName } from '../../sim/protocol';
import { TUNE } from '../../sim/tune';
import type { Tune } from '../../sim/tune';
import type { CfSocket } from './room';

export interface ArenaSeat { ticket: string; name: string; side: number }
interface LobbyPilot { id: number; ws: CfSocket; name: string; side: number; joinedAt: number }

export class ArenaLobby {
  private pilots = new Map<number, LobbyPilot>();
  private nextId = 1;
  private order = 0;
  private bots = false;
  /** Wall-clock end of the countdown (ms), 0 when no countdown runs. */
  private startAt = 0;
  private starting = false;
  private notice = '';
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    /** Creates the match room and seats the pilots there; the match id, or null on failure. */
    private createMatch: (seats: ArenaSeat[], bots: boolean) => Promise<string | null>,
    private tune: Tune = TUNE,
    private now: () => number = () => Date.now(),
  ) {}

  get count(): number {
    return this.pilots.size;
  }

  join(ws: CfSocket, requestedName?: string | null, requestedSide?: string | number | null): boolean {
    const size = this.tune.arena.teamSize;
    if (this.pilots.size >= size * 2) {
      ws.close(CLOSE.ROOM_FULL, 'the Arena lobby is full');
      return false;
    }
    const want = Number(requestedSide) === 2 ? 2 : 1;
    const side = this.sideCount(want) < size ? want : 3 - want;
    const p: LobbyPilot = { id: this.nextId++, ws, name: cleanName(requestedName) || 'Pilot', side, joinedAt: this.order++ };
    this.pilots.set(p.id, p);
    if (this.pilots.size === 1) this.bots = false; // a new host starts from a clear choice
    ws.addEventListener('message', (e: MessageEvent) => this.onMessage(p, e.data));
    ws.addEventListener('close', () => this.leave(p.id));
    ws.addEventListener('error', () => this.leave(p.id));
    this.notice = '';
    this.update();
    if (!this.timer) this.timer = setInterval(() => this.update(), 250);
    return true;
  }

  private leave(id: number): void {
    if (!this.pilots.delete(id)) return;
    if (!this.pilots.size && this.timer) { clearInterval(this.timer); this.timer = null; this.startAt = 0; }
    this.update();
  }

  private sideCount(side: number): number {
    let n = 0;
    for (const p of this.pilots.values()) if (p.side === side) n++;
    return n;
  }

  /** The host: the pilot who has waited longest. */
  private host(): LobbyPilot | undefined {
    let h: LobbyPilot | undefined;
    for (const p of this.pilots.values()) if (!h || p.joinedAt < h.joinedAt) h = p;
    return h;
  }

  private onMessage(p: LobbyPilot, data: unknown): void {
    if (typeof data !== 'string' || data.length > 200 || !this.pilots.has(p.id)) return;
    let msg: { type?: unknown; side?: unknown; on?: unknown };
    try { msg = JSON.parse(data); } catch { return; }
    if (msg.type === 'side' && (msg.side === 1 || msg.side === 2) && msg.side !== p.side && this.sideCount(msg.side) < this.tune.arena.teamSize) {
      p.side = msg.side;
      p.joinedAt = this.order++; // switching sides counts as the latest join for balancing
    } else if (msg.type === 'bots' && this.host() === p) {
      this.bots = msg.on === true;
    } else return;
    this.update();
  }

  /** Countdown rules, then the lobby state to every pilot. */
  update(): void {
    const a = this.tune.arena, now = this.now();
    const ready = this.bots ? this.pilots.size >= 1 : this.sideCount(1) >= 1 && this.sideCount(2) >= 1;
    if (!ready || this.starting) { if (!this.starting) this.startAt = 0; }
    else {
      if (!this.startAt) this.startAt = now + a.lobbyCountdownSeconds * 1000;
      if (this.pilots.size >= a.teamSize * 2) this.startAt = Math.min(this.startAt, now + a.fullLobbySeconds * 1000);
      if (now >= this.startAt) void this.start();
    }
    this.broadcast();
  }

  /** Move the latest joiners off the bigger side until the sides differ by at most one. */
  balance(): void {
    for (;;) {
      const c1 = this.sideCount(1), c2 = this.sideCount(2);
      if (Math.abs(c1 - c2) <= 1) return;
      const big = c1 > c2 ? 1 : 2;
      const latest = [...this.pilots.values()].filter((p) => p.side === big).sort((x, y) => y.joinedAt - x.joinedAt)[0];
      latest.side = 3 - big;
    }
  }

  private async start(): Promise<void> {
    if (this.starting) return;
    this.starting = true;
    this.balance();
    const going = [...this.pilots.values()];
    const seats = going.map((p) => ({ ticket: crypto.randomUUID(), name: p.name, side: p.side }));
    this.broadcast();
    let match: string | null = null;
    try { match = await this.createMatch(seats, this.bots); } catch { match = null; }
    this.starting = false;
    if (!match) {
      this.startAt = 0;
      this.notice = 'Could not start the match. Trying again.';
      this.update();
      return;
    }
    going.forEach((p, i) => {
      if (!this.pilots.has(p.id)) return;
      this.send(p, JSON.stringify({ type: 'match', match, ticket: seats[i].ticket, side: seats[i].side }));
      this.pilots.delete(p.id);
    });
    this.startAt = 0;
    if (!this.pilots.size && this.timer) { clearInterval(this.timer); this.timer = null; }
    this.update();
  }

  /** What one pilot sees: both sides, who hosts, the bots choice and the countdown. */
  frame(forId: number): { type: 'lobby'; you: number; host: number; bots: boolean; size: number; pilots: { id: number; name: string; side: number }[]; left: number; starting: boolean; notice: string } {
    const left = this.startAt ? Math.max(0, Math.ceil((this.startAt - this.now()) / 1000)) : -1;
    return { type: 'lobby', you: forId, host: this.host()?.id ?? 0, bots: this.bots, size: this.tune.arena.teamSize, pilots: [...this.pilots.values()].sort((x, y) => x.joinedAt - y.joinedAt).map((p) => ({ id: p.id, name: p.name, side: p.side })), left, starting: this.starting, notice: this.notice };
  }

  private broadcast(): void {
    for (const p of this.pilots.values()) this.send(p, JSON.stringify(this.frame(p.id)));
  }

  private send(p: LobbyPilot, msg: string): void {
    try { p.ws.send(msg); } catch { /* closing */ }
  }
}
