// Shapes the server sends (prototypes/prospectors/server). The client never builds these itself.

export type Money = { currency: string; amount: number };

export interface Cell {
  hp: number;
  max: number;
  hard: number;
}

export interface Loot {
  kind: 'currency' | 'item' | 'chest';
  currency?: string;
  min?: number;
  max?: number;
  item_type?: string;
  item_id?: string;
  qty?: number;
  chest?: string;
}

export interface BoardView {
  board_id: string;
  world_id: number;
  board_index: number;
  status: string;
  hp_remaining: number;
  width: number;
  height: number;
  cells: Cell[];
  treasures: { id: string; cell: number; loot: Loot; collected: boolean }[];
  hidden_treasures: number;
  cleared_at: number | null;
}

export interface Tile {
  tile_id: string;
  x: number;
  y: number;
  type: string;
  level: number;
  timer_ends_at: number | null;
  upgrade_cost: Money | null;
  base_rate_per_hour: Record<string, number>;
}

export interface Timer {
  timer_id: string;
  kind: 'excavate' | 'open' | 'raid_penalty' | 'upkeep';
  payload: { tile_id?: string; chest?: string; guard_id?: string; raid_id?: string };
  started_at: number;
  ends_at: number;
}

export interface Tool {
  tool_id: string;
  name: string;
  tier: number;
  dice_min: number;
  dice_max: number;
  hardness: number;
}

export interface IdleSummary {
  resources: Record<string, number>;
  capped_amounts: Record<string, number>;
  converted_scraps: number;
  offline_seconds: number;
  elapsed_seconds: number;
}

export interface PlayerState {
  account: { account_id: string; handle: string | null; auth_provider: string; status: string; registered: boolean };
  player: { level: number; xp: number; schema_version: number; settings: Record<string, unknown> };
  meta_form: string;
  currencies: Record<string, number>;
  caps: Record<string, number>;
  tiles: Tile[];
  next_unlock_cost: Money;
  idle: { max_offline_seconds: number; accrued_at: number };
  inventory: { item_type: string; item_id: string; qty: number }[];
  tools: Tool[];
  boards: BoardView[];
  timers: Timer[];
  guards: { guard_id: string; tile_id: string | null; strength: number; upkeep_cost: number; active: number }[];
  tokens: { refresh_tokens: number; max: number; next_grant_at: number; pity: number; pity_threshold: number } | null;
  raid: { cooldown_ends_at: number; shield_ends_at: number };
  state_version: number;
  server_time: number;
  idle_summary?: IdleSummary | null;
  tokens_granted?: number;
  migrated_from?: number | null;
}

export interface RollResult {
  board_id: string;
  faces: { face: string; cell: number | null; damage: number; blocked: boolean }[];
  tile_deltas: { cell: number; hp_before: number; hp_after: number }[];
  treasures_revealed: { id: string; cell: number; loot: Loot }[];
  board_cleared: boolean;
  xp_gained: number;
  pity: { score: number; threshold: number; forced_lucky: boolean; grant: Record<string, number> | null };
  refresh_tokens: number;
  board: BoardView;
  state_version: number;
  replayed?: boolean;
}

export interface Feature {
  enabled: boolean;
  disabled_message: string;
}

export interface MailItem {
  mail_id: string;
  kind: 'raid_report' | 'system' | 'reward' | 'announcement';
  payload: Record<string, unknown>;
  created_at: number;
  read_at: number | null;
}
