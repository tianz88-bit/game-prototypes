// Dig site (BRIEF 2, 6): world boards, server-side dice rolls, tap-to-collect, dig tokens and pity.
import { runAction } from './context';
import type { Ctx } from './context';
import type { Config } from './config';
import type { DiceFace, LootEntry, WorldDef } from './defaults';
import { applyGrants, capsFor, currencyStmts, itemStmt, levelForXp, loadBalances, loadTiles } from './economy';
import { chestStmts } from './timers';
import { ApiError, Rng, bad, parseJson, randomU32, str, uuid } from './util';
import type { D1Like, D1Stmt } from './util';

export const BOARD_STATE_VERSION = 2;

export interface Cell {
  hp: number;
  max: number;
  hard: number;
}
export interface Treasure {
  id: string;
  cell: number;
  loot: LootEntry;
  revealed: boolean;
  collected: boolean;
}
export interface BoardState {
  v: number;
  width: number;
  height: number;
  cells: Cell[];
  treasures: Treasure[];
  flood: null | { level: number };
}

export interface BoardRow {
  board_id: string;
  account_id: string;
  world_id: number;
  board_index: number;
  state: string;
  hp_remaining: number;
  status: string;
  seed: number;
  created_at: number;
  cleared_at: number | null;
}

export interface ToolDef {
  tool_id: string;
  name: string;
  tier: number;
  dice_min: number;
  dice_max: number;
  hardness: number;
}

export function generateBoard(world: WorldDef, seed: number): BoardState {
  const rng = new Rng(seed);
  const n = world.width * world.height;
  const cells: Cell[] = [];
  for (let i = 0; i < n; i++) {
    const hp = rng.int(world.cell_hp[0], world.cell_hp[1]);
    cells.push({ hp, max: hp, hard: world.hardness });
  }
  // Treasures never sit in the top layer, so at least one layer has to be dug first.
  const candidates = [...Array(n).keys()].filter((i) => i >= world.width);
  const count = Math.min(candidates.length, rng.int(world.treasures[0], world.treasures[1]));
  const treasures: Treasure[] = [];
  for (let t = 0; t < count; t++) {
    const cell = candidates.splice(Math.floor(rng.next() * candidates.length), 1)[0];
    treasures.push({ id: `t${t}`, cell, loot: rng.weighted(world.loot), revealed: false, collected: false });
  }
  return { v: BOARD_STATE_VERSION, width: world.width, height: world.height, cells, treasures, flood: null };
}

export function newBoardStmt(db: D1Like, accountId: string, world: WorldDef, index: number, now: number): { stmt: D1Stmt; board_id: string } {
  const seed = randomU32();
  const state = generateBoard(world, seed);
  const board_id = uuid();
  const hp = state.cells.reduce((s, c) => s + c.hp, 0);
  return {
    board_id,
    stmt: db
      .prepare('INSERT INTO boards (board_id, account_id, world_id, board_index, state, hp_remaining, status, seed, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(board_id, accountId, world.world_id, index, JSON.stringify(state), hp, 'active', seed, now),
  };
}

/** What the client may see: no seed, no unrevealed treasure positions or loot. */
export function boardView(row: BoardRow): Record<string, unknown> {
  const s = parseJson<BoardState>(row.state, { v: 2, width: 0, height: 0, cells: [], treasures: [], flood: null });
  return {
    board_id: row.board_id,
    world_id: row.world_id,
    board_index: row.board_index,
    status: row.status,
    hp_remaining: row.hp_remaining,
    width: s.width,
    height: s.height,
    cells: s.cells.map((c) => ({ hp: c.hp, max: c.max, hard: c.hard })),
    treasures: s.treasures.filter((t) => t.revealed).map((t) => ({ id: t.id, cell: t.cell, loot: t.loot, collected: t.collected })),
    hidden_treasures: s.treasures.filter((t) => !t.revealed).length,
    flood: s.flood,
    cleared_at: row.cleared_at,
  };
}

export interface RollOutcome {
  faces: { face: string; cell: number | null; damage: number; blocked: boolean }[];
  tile_deltas: { cell: number; hp_before: number; hp_after: number }[];
  treasures_revealed: { id: string; cell: number; loot: LootEntry }[];
  cleared: boolean;
}

function frontRow(s: BoardState): number {
  for (let r = 0; r < s.height; r++) for (let c = 0; c < s.width; c++) if (s.cells[r * s.width + c].hp > 0) return r;
  return -1;
}

function pickTarget(s: BoardState, face: DiceFace, rng: Rng): number | null {
  const alive = (i: number): boolean => s.cells[i].hp > 0;
  if (face.target === 'treasure') {
    const hidden = s.treasures.filter((t) => !t.revealed);
    if (hidden.length > 0) {
      const t = rng.pick(hidden);
      const col = t.cell % s.width;
      // Top-most unbroken cell in the treasure's column, at or above it.
      for (let r = 0; r * s.width + col <= t.cell; r++) if (alive(r * s.width + col)) return r * s.width + col;
    }
  }
  if (face.target === 'any' || face.target === 'treasure') {
    const all = s.cells.map((_, i) => i).filter(alive);
    if (all.length > 0 && face.target === 'any') return rng.pick(all);
  }
  const row = frontRow(s);
  if (row < 0) return null;
  const options = [...Array(s.width).keys()].map((c) => row * s.width + c).filter(alive);
  return rng.pick(options);
}

/** Pure dice resolution against a board. Mutates `s`. Deterministic from the rng seed. */
export function resolveRoll(s: BoardState, tool: ToolDef, faces: DiceFace[], rng: Rng, forceLucky: boolean): RollOutcome {
  const out: RollOutcome = { faces: [], tile_deltas: [], treasures_revealed: [], cleared: false };
  const dice = rng.int(tool.dice_min, tool.dice_max);
  const lucky = faces.find((f) => f.face === 'lucky');
  for (let i = 0; i < dice; i++) {
    if (s.cells.every((c) => c.hp <= 0)) break;
    const face = i === 0 && forceLucky && lucky ? lucky : rng.weighted(faces);
    if (face.damage <= 0) {
      out.faces.push({ face: face.face, cell: null, damage: 0, blocked: false });
      continue;
    }
    const cell = pickTarget(s, face, rng);
    if (cell === null) break;
    const c = s.cells[cell];
    const blocked = tool.hardness < c.hard;
    const before = c.hp;
    if (!blocked) c.hp = Math.max(0, c.hp - face.damage);
    out.faces.push({ face: face.face, cell, damage: blocked ? 0 : before - c.hp, blocked });
    if (c.hp !== before) out.tile_deltas.push({ cell, hp_before: before, hp_after: c.hp });
    if (c.hp === 0) {
      for (const t of s.treasures) {
        if (t.cell === cell && !t.revealed) {
          t.revealed = true;
          out.treasures_revealed.push({ id: t.id, cell: t.cell, loot: t.loot });
        }
      }
    }
  }
  out.cleared = s.cells.every((c) => c.hp <= 0);
  return out;
}

export interface TokenRow {
  account_id: string;
  refresh_tokens: number;
  last_grant_at: number;
  pity_score: number;
}

export interface TokenCfg {
  starting: number;
  max: number;
  grant_amount: number;
  grant_interval_ms: number;
  cost_per_roll: number;
}

/** Lazy daily grant: whole intervals since last_grant_at, up to the max held. */
export function grantTokens(cfg: Config, row: TokenRow, now: number): { refresh_tokens: number; last_grant_at: number; granted: number } {
  const t = cfg.get<TokenCfg>('dig_tokens');
  const last = Math.min(row.last_grant_at, now);
  const intervals = Math.floor((now - last) / t.grant_interval_ms);
  if (intervals <= 0) return { refresh_tokens: row.refresh_tokens, last_grant_at: last, granted: 0 };
  const target = row.refresh_tokens >= t.max ? row.refresh_tokens : Math.min(t.max, row.refresh_tokens + intervals * t.grant_amount);
  return { refresh_tokens: target, last_grant_at: last + intervals * t.grant_interval_ms, granted: target - row.refresh_tokens };
}

export async function loadTools(db: D1Like): Promise<ToolDef[]> {
  return (await db.prepare('SELECT * FROM tools ORDER BY tier').all<ToolDef>()).results;
}

function worldDef(cfg: Config, worldId: number): WorldDef | undefined {
  return cfg.get<WorldDef[]>('worlds').find((w) => w.world_id === worldId);
}

/** After a clear: the next board in the world, or the first board of the next world. */
export function nextBoardStmts(ctx: Ctx, cleared: BoardRow): D1Stmt[] {
  const worlds = ctx.cfg.get<WorldDef[]>('worlds');
  const world = worldDef(ctx.cfg, cleared.world_id);
  if (world && cleared.board_index + 1 < world.boards) return [newBoardStmt(ctx.db, ctx.accountId, world, cleared.board_index + 1, ctx.now).stmt];
  const idx = worlds.findIndex((w) => w.world_id === cleared.world_id);
  const next = worlds[idx + 1];
  return next ? [newBoardStmt(ctx.db, ctx.accountId, next, 0, ctx.now).stmt] : [];
}

async function loadBoard(ctx: Ctx, boardId: string): Promise<BoardRow> {
  const row = await ctx.db.prepare('SELECT * FROM boards WHERE board_id = ? AND account_id = ?').bind(boardId, ctx.accountId).first<BoardRow>();
  if (!row) throw new ApiError(404, 'board_not_found');
  return row;
}

export async function roll(ctx: Ctx): Promise<Record<string, unknown>> {
  ctx.cfg.require('dig');
  const boardId = str(ctx.body, 'board_id');
  const toolId = str(ctx.body, 'tool', 40);
  return runAction(ctx, 'dig/roll', async () => {
    const board = await loadBoard(ctx, boardId);
    if (board.status !== 'active') throw new ApiError(409, 'board_not_active');
    const owned = await ctx.db.prepare('SELECT t.* FROM player_tools p JOIN tools t ON t.tool_id = p.tool_id WHERE p.account_id = ? AND p.tool_id = ?').bind(ctx.accountId, toolId).first<ToolDef>();
    if (!owned) throw new ApiError(403, 'tool_not_owned');
    const tokRow = await ctx.db.prepare('SELECT * FROM tokens WHERE account_id = ?').bind(ctx.accountId).first<TokenRow>();
    if (!tokRow) throw new ApiError(500, 'no_token_row');
    const tcfg = ctx.cfg.get<TokenCfg>('dig_tokens');
    const g = grantTokens(ctx.cfg, tokRow, ctx.now);
    if (g.refresh_tokens < tcfg.cost_per_roll) throw new ApiError(409, 'no_refresh_tokens', 'No refresh tokens left', { refresh_tokens: g.refresh_tokens, next_grant_at: g.last_grant_at + tcfg.grant_interval_ms });

    const pity = ctx.cfg.get<{ threshold: number; payout: string; grant: Record<string, number> }>('pity');
    const forceLucky = pity.payout === 'force_lucky' && tokRow.pity_score >= pity.threshold;
    const seed = randomU32();
    const state = parseJson<BoardState>(board.state, null as unknown as BoardState);
    const outcome = resolveRoll(state, owned, ctx.cfg.get<DiceFace[]>('dice_faces'), new Rng(seed), forceLucky);

    let pityScore = outcome.treasures_revealed.length > 0 || forceLucky ? 0 : tokRow.pity_score + 1;
    const statements: D1Stmt[] = [];
    let pityGrant: Record<string, number> | null = null;
    if (pity.payout === 'grant' && pityScore >= pity.threshold) {
      const tiles = await loadTiles(ctx.db, ctx.accountId);
      const out = applyGrants(ctx.cfg, await loadBalances(ctx.db, ctx.accountId), pity.grant, capsFor(ctx.cfg, tiles));
      statements.push(...currencyStmts(ctx.db, ctx.accountId, out.granted));
      pityGrant = out.granted;
      pityScore = 0;
    }
    const hp = state.cells.reduce((s, c) => s + c.hp, 0);
    statements.push(
      ctx.db.prepare('UPDATE tokens SET refresh_tokens = ?, last_grant_at = ?, pity_score = ? WHERE account_id = ?').bind(g.refresh_tokens - tcfg.cost_per_roll, g.last_grant_at, pityScore, ctx.accountId),
      ctx.db.prepare('UPDATE boards SET state = ?, hp_remaining = ?, status = ?, cleared_at = ? WHERE board_id = ?').bind(JSON.stringify(state), hp, outcome.cleared ? 'cleared' : 'active', outcome.cleared ? ctx.now : null, board.board_id),
    );
    let xpGain = 0;
    if (outcome.cleared) {
      statements.push(...nextBoardStmts(ctx, board));
      xpGain = worldDef(ctx.cfg, board.world_id)?.xp_per_clear ?? 0;
      const p = await ctx.db.prepare('SELECT xp FROM players WHERE account_id = ?').bind(ctx.accountId).first<{ xp: number }>();
      const xp = (p?.xp ?? 0) + xpGain;
      statements.push(ctx.db.prepare('UPDATE players SET xp = ?, level = ? WHERE account_id = ?').bind(xp, levelForXp(ctx.cfg, xp), ctx.accountId));
    }
    const result = {
      board_id: board.board_id,
      tool: toolId,
      seed,
      faces: outcome.faces,
      tile_deltas: outcome.tile_deltas,
      treasures_revealed: outcome.treasures_revealed,
      board_cleared: outcome.cleared,
      xp_gained: xpGain,
      pity: { score: pityScore, threshold: pity.threshold, forced_lucky: forceLucky, grant: pityGrant },
      refresh_tokens: g.refresh_tokens - tcfg.cost_per_roll,
      board: boardView({ ...board, state: JSON.stringify(state), hp_remaining: hp, status: outcome.cleared ? 'cleared' : 'active', cleared_at: outcome.cleared ? ctx.now : null }),
    };
    return { statements, result, audit: 'roll', events: [{ type: 'roll', payload: { board_id: board.board_id, tool: toolId, faces: outcome.faces.map((f) => f.face), revealed: outcome.treasures_revealed.length } }] };
  });
}

export async function collect(ctx: Ctx): Promise<Record<string, unknown>> {
  ctx.cfg.require('dig');
  const boardId = str(ctx.body, 'board_id');
  const treasureId = str(ctx.body, 'treasure_id', 40);
  return runAction(ctx, 'dig/collect', async () => {
    const board = await loadBoard(ctx, boardId);
    const state = parseJson<BoardState>(board.state, null as unknown as BoardState);
    const t = state.treasures.find((x) => x.id === treasureId);
    if (!t || !t.revealed) throw new ApiError(409, 'treasure_not_revealed');
    if (t.collected) throw new ApiError(409, 'treasure_already_collected');
    t.collected = true;
    const seed = randomU32();
    const rng = new Rng(seed);
    const statements: D1Stmt[] = [ctx.db.prepare('UPDATE boards SET state = ? WHERE board_id = ?').bind(JSON.stringify(state), board.board_id)];
    const reward: Record<string, unknown> = { kind: t.loot.kind };
    if (t.loot.kind === 'currency') {
      const tiles = await loadTiles(ctx.db, ctx.accountId);
      const out = applyGrants(ctx.cfg, await loadBalances(ctx.db, ctx.accountId), { [t.loot.currency]: rng.int(t.loot.min, t.loot.max) }, capsFor(ctx.cfg, tiles));
      statements.push(...currencyStmts(ctx.db, ctx.accountId, out.granted));
      Object.assign(reward, out);
    } else if (t.loot.kind === 'item') {
      statements.push(itemStmt(ctx.db, ctx.accountId, t.loot.item_type, t.loot.item_id, t.loot.qty));
      Object.assign(reward, { item_type: t.loot.item_type, item_id: t.loot.item_id, qty: t.loot.qty });
    } else {
      const c = await chestStmts(ctx, t.loot.chest);
      statements.push(...c.statements);
      Object.assign(reward, { chest: t.loot.chest, timer: c.timer });
    }
    return {
      statements,
      result: { board_id: board.board_id, treasure_id: t.id, seed, reward },
      audit: 'collect',
      events: [{ type: 'collect', payload: { board_id: board.board_id, treasure_id: t.id, loot: t.loot.kind } }],
    };
  });
}

export async function listBoards(ctx: Ctx): Promise<Record<string, unknown>> {
  const raw = ctx.url.searchParams.get('world_id');
  const worldId = raw === null ? null : Number(raw);
  if (raw !== null && !Number.isInteger(worldId)) throw bad('invalid_world_id');
  const rows = worldId === null
    ? (await ctx.db.prepare('SELECT * FROM boards WHERE account_id = ? ORDER BY world_id, board_index').bind(ctx.accountId).all<BoardRow>()).results
    : (await ctx.db.prepare('SELECT * FROM boards WHERE account_id = ? AND world_id = ? ORDER BY board_index').bind(ctx.accountId, worldId).all<BoardRow>()).results;
  return { boards: rows.map(boardView), worlds: ctx.cfg.get<WorldDef[]>('worlds').map((w) => ({ world_id: w.world_id, name: w.name, boards: w.boards })) };
}

