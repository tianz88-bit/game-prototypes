// Initial values for the remote-config table (BRIEF.md sections 3, 7, 12).
//
// The `config` table in D1 is the only place tuning lives. These values are written into it once,
// the first time a key is missing (INSERT OR IGNORE), and are never read again after that: retune by
// editing the table (admin page, POST /admin/config, or wrangler d1 execute), not this file.
//
// PLACEHOLDERS: the source design doc (prospectors-design-notes.pdf) is not in the repo, so every
// number below is a stand-in chosen only so the loop runs. Tian retunes them in the table.

export interface FeatureFlag {
  enabled: boolean;
  disabled_message: string;
}

export interface DiceFace {
  face: 'miss' | 'strike' | 'critical' | 'wild' | 'lucky';
  weight: number;
  damage: number;
  /** front: top-most unbroken layer. any: any unbroken cell. treasure: the cell above a hidden treasure. */
  target: 'front' | 'any' | 'treasure';
}

export type LootEntry =
  | { weight: number; kind: 'currency'; currency: string; min: number; max: number }
  | { weight: number; kind: 'item'; item_type: string; item_id: string; qty: number }
  | { weight: number; kind: 'chest'; chest: string };

export interface WorldDef {
  world_id: number;
  name: string;
  boards: number;
  width: number;
  height: number;
  cell_hp: [number, number];
  hardness: number;
  treasures: [number, number];
  loot: LootEntry[];
  xp_per_clear: number;
}

export interface CostCurve {
  currency: string;
  base: number;
  growth: number;
  max_level?: number;
}

export interface ChestType {
  weight: number;
  open_seconds: number;
  contents: Record<string, [number, number]>;
}

export interface ShopItem {
  item_id: string;
  grant: { kind: 'item'; item_type: string; item_id: string; qty: number } | { kind: 'currency'; currency: string; amount: number } | { kind: 'guard'; strength: number; upkeep_cost: number };
  price: { currency: string; amount: number };
}

export const FEATURE_KEYS = ['dig', 'base', 'timers', 'potions', 'mail', 'shop', 'raiding', 'markets', 'relics', 'flooding', 'monetisation', 'guild_chat'] as const;
export type Feature = (typeof FEATURE_KEYS)[number];

/** Keys never sent to clients. */
export const PRIVATE_KEYS = new Set(['admin_accounts', 'hidden_seed', 'handle_rules', 'retention', 'worlds', 'chest_types']);

const flag = (enabled: boolean, disabled_message: string): FeatureFlag => ({ enabled, disabled_message });

export const DEFAULT_CONFIG: Record<string, unknown> = {
  // Kill switches / phase flags (BRIEF 7, 12). Phase 2/3 systems ship off.
  'feature.dig': flag(true, 'Digging is paused for maintenance.'),
  'feature.base': flag(true, 'The base is paused for maintenance.'),
  'feature.timers': flag(true, 'Timers are paused for maintenance.'),
  'feature.potions': flag(true, 'Potions are paused for maintenance.'),
  'feature.mail': flag(true, 'Mail is paused for maintenance.'),
  'feature.shop': flag(true, 'The shop is closed for maintenance.'),
  'feature.raiding': flag(false, 'Raiding is not open yet.'),
  'feature.markets': flag(false, 'Markets are not open yet.'),
  'feature.relics': flag(false, 'Relics are not open yet.'),
  'feature.flooding': flag(false, 'Flooding is not active.'),
  'feature.monetisation': flag(false, 'Purchases are not open yet.'),
  'feature.guild_chat': flag(false, 'Guild chat is not open yet.'),

  // BRIEF 10 open decisions, parameterised.
  meta_form: 'guild_base', // guild_base | ship
  gold_cap: { enabled: false, value: 100000 },
  overflow: { mode: 'discard', scraps_per_unit: { gold: 0.01, gems: 5 } }, // discard | convert_to_scraps
  market: { proximity_metric: 'manhattan_to_nearest_vault', proximity_bonus_per_step: 0 },

  dice_faces: [
    { face: 'miss', weight: 30, damage: 0, target: 'front' },
    { face: 'strike', weight: 45, damage: 1, target: 'front' },
    { face: 'critical', weight: 15, damage: 3, target: 'front' },
    { face: 'wild', weight: 6, damage: 5, target: 'any' },
    { face: 'lucky', weight: 4, damage: 5, target: 'treasure' },
  ] satisfies DiceFace[],
  // payout: force_lucky (first die of the next roll is Lucky) | grant (currencies below)
  pity: { threshold: 8, payout: 'force_lucky', grant: { gems: 5 } },
  dig_tokens: { starting: 15, max: 30, grant_amount: 10, grant_interval_ms: 86_400_000, cost_per_roll: 1 },

  worlds: [
    {
      world_id: 1, name: 'Quarry', boards: 3, width: 5, height: 5, cell_hp: [1, 3], hardness: 1, treasures: [2, 3], xp_per_clear: 20,
      loot: [
        { weight: 50, kind: 'currency', currency: 'gems', min: 1, max: 3 },
        { weight: 30, kind: 'currency', currency: 'gold', min: 20, max: 60 },
        { weight: 20, kind: 'chest', chest: 'wooden' },
      ],
    },
    {
      world_id: 2, name: 'Deep Mine', boards: 3, width: 6, height: 6, cell_hp: [2, 5], hardness: 2, treasures: [3, 4], xp_per_clear: 40,
      loot: [
        { weight: 45, kind: 'currency', currency: 'gems', min: 2, max: 5 },
        { weight: 25, kind: 'currency', currency: 'gold', min: 50, max: 120 },
        { weight: 20, kind: 'chest', chest: 'iron' },
        { weight: 10, kind: 'item', item_type: 'relic_piece', item_id: 'shard', qty: 1 },
      ],
    },
  ] satisfies WorldDef[],
  levels: { xp_per_level: 100 },

  starting_currencies: { gold: 300, gems: 20, scraps: 0 },
  starting_tools: ['pickaxe'],
  starting_tiles: [
    { x: 3, y: 3, type: 'excavate' },
    { x: 4, y: 3, type: 'workshop' },
    { x: 3, y: 4, type: 'vault' },
  ],
  base_grid: { width: 8, height: 8 },
  tile_unlock_cost: { currency: 'gold', base: 100, growth: 1.6 } satisfies CostCurve,
  tile_upgrade_cost: {
    excavate: { currency: 'gold', base: 150, growth: 1.8, max_level: 10 },
    workshop: { currency: 'gold', base: 150, growth: 1.8, max_level: 10 },
    vault: { currency: 'gold', base: 200, growth: 1.9, max_level: 10 },
    market: { currency: 'gold', base: 250, growth: 1.9, max_level: 10 },
    pedestal: { currency: 'gems', base: 20, growth: 1.7, max_level: 5 },
    guardhouse: { currency: 'gold', base: 250, growth: 1.9, max_level: 5 },
  } satisfies Record<string, CostCurve>,
  // Which tile types need which feature flag to be unlocked.
  tile_features: { market: 'markets', pedestal: 'relics', guardhouse: 'raiding' },

  excavate: { base_seconds: 600, level_factor: 0.92 },
  workshop: { speed_per_level: 0.1 },
  chest_types: {
    wooden: { weight: 70, open_seconds: 300, contents: { gold: [30, 80], gems: [0, 2] } },
    iron: { weight: 25, open_seconds: 1800, contents: { gold: [80, 200], gems: [1, 4], scraps: [5, 15] } },
    golden: { weight: 5, open_seconds: 7200, contents: { gold: [300, 600], gems: [5, 12] } },
  } satisfies Record<string, ChestType>,
  hidden_seed: { variance: 0.2 },

  // Offline / idle (BRIEF 2, 6). Rates are per hour per tile level.
  idle: { max_offline_seconds: 28_800, min_seconds: 60, rates: { excavate: { scraps: 6 }, workshop: { gold: 30 }, market: { gold: 40 } } },
  vault_caps: { gems: { base: 200, per_level: 100 }, scraps: { base: 500, per_level: 250 } },

  potions: { haste_seconds: 900 },

  // Raiding (phase 2; behind feature.raiding).
  raids: {
    band_base: 2, exposure_per_level: 0.2, protection_hours: 72, same_defender_hours: 24,
    attacker_cooldown_minutes: 30, defender_shield_minutes: 120, expire_minutes: 30, max_actions: 3,
    attack_base: 10, attack_per_level: 3, defence_per_tile_level: 4,
    loot_pct_base: 0.05, loot_pct_per_defender_level: 0.005, loot_pct_max: 0.3, lootable: ['gold', 'scraps'],
    penalty_seconds: 1800, targets_limit: 10,
  },
  guards: { radius: 1, upkeep_interval_ms: 86_400_000, capacity_per_level: 1 },

  handle_rules: {
    min: 3, max: 16, change_cost_gems: 50,
    reserved: ['admin', 'system', 'prospectors', 'support', 'moderator', 'official', 'staff'],
    profanity: ['damn', 'crap'], // placeholder list: replace with the real filter list
  },
  sessions: { access_ttl_ms: 86_400_000, refresh_ttl_ms: 2_592_000_000, max_per_account: 5 },
  rate_limit: { per_minute: 60, burst: 120 },
  mail: { poll_seconds: 900, expiry_days: 30 },
  announcements: [] as { id: string; title: string; body: string; starts_at?: number; ends_at?: number }[],
  shop: {
    rotation_size: 4,
    items: [
      { item_id: 'haste_1', grant: { kind: 'item', item_type: 'potion_haste', item_id: 'haste', qty: 1 }, price: { currency: 'gems', amount: 5 } },
      { item_id: 'instant_1', grant: { kind: 'item', item_type: 'potion_instant', item_id: 'instant', qty: 1 }, price: { currency: 'gems', amount: 15 } },
      { item_id: 'dispel_1', grant: { kind: 'item', item_type: 'potion_dispel', item_id: 'dispel', qty: 1 }, price: { currency: 'gems', amount: 10 } },
      { item_id: 'gems_100', grant: { kind: 'currency', currency: 'gems', amount: 100 }, price: { currency: 'cash', amount: 199 } },
      { item_id: 'guard_basic', grant: { kind: 'guard', strength: 5, upkeep_cost: 20 }, price: { currency: 'gold', amount: 400 } },
      { item_id: 'key_ingredient', grant: { kind: 'item', item_type: 'ingredient', item_id: 'key', qty: 1 }, price: { currency: 'cash', amount: 99 } },
    ],
  } as { rotation_size: number; items: ShopItem[] },
  client_versions: {
    web: { min: '0.0.0', current: '0.1.0' },
    ios: { min: '0.0.0', current: '0.1.0' },
    android: { min: '0.0.0', current: '0.1.0' },
  },
  events: { sample_rate: { roll: 1, collect: 1, raid: 1, purchase: 1, session: 1, claim: 1 } },
  retention: { audit_days: 90, events_days: 90, deleted_account_days: 30, requests_days: 7 },
  admin_accounts: [] as string[],
};
