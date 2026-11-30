import { getBridge, isPlaygamaBuild } from './platform';
import { LEVELS } from './game/levels';
import { PUZZLE_CONTRACTS } from './game/puzzle-contracts';
import { tune } from './tune';

export const SAVE_KEY = 'densha-domino:save:v2';
const BRIDGE_SAVE = 'kaiten-express:progress:v3';
const BRIDGE_SETTINGS = 'kaiten-express:sound:v1';
const EFFECTS_KEY = 'kaiten-express:effects';
const MUSIC_KEY = 'kaiten-express:music';

export interface Save {
  v: 2;
  level: number;
  stars: number[];
  tutorialEdition?: number;
  unlockAll?: boolean;
  records?: Record<string, { moves: number; chain: number }>;
  hearts?: number;
  heartsAt?: number;
  attemptLevel?: number;
  pass?: boolean;
  ads?: { day: string; count: number };
}

const emptySave = (): Save => ({ v: 2, level: 0, stars: [], tutorialEdition: 3 });
export const player = { save: emptySave(), sound: { effects: true, music: true } };
const previous = new Map<string, string>();
const pending = new Map<string, string>();
let writing = false;
let canWriteToBridge = false;
let retry = 0;

function parse<T>(raw: unknown): Partial<T> | undefined {
  try {
    const data: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return data && typeof data === 'object' ? data as Partial<T> : undefined;
  } catch {
    return undefined;
  }
}

function migrate(raw: unknown): Save {
  const data = parse<Save>(raw);
  if (data?.v !== 2 || !Array.isArray(data.stars)) return emptySave();
  const save: Save = {
    ...data, v: 2, level: Number.isInteger(data.level) ? data.level! : 0,
    stars: Array.from(data.stars.slice(0, LEVELS.length), value => [1, 2, 3].includes(value) ? value : 0),
  };
  const insertLesson = (index: number) => {
    if (save.stars.length > index) save.stars.splice(index, 0, 0);
    // Return a player at the insertion boundary to the new lesson.
    if (save.level > index) save.level++;
    if (Number.isInteger(save.attemptLevel) && save.attemptLevel! >= index) save.attemptLevel!++;
  };
  if (save.tutorialEdition !== 2 && save.tutorialEdition !== 3) insertLesson(2);
  if (save.tutorialEdition !== 3) {
    const reverseLesson = 4;
    // Builds immediately after the insertion still wrote edition 2. Their named
    // results identify the new layout even though the edition field did not change.
    if (!save.records?.[LEVELS[reverseLesson].name]) insertLesson(reverseLesson);
    for (const [index, level] of LEVELS.entries()) {
      const record = save.records?.[level.name];
      const par = PUZZLE_CONTRACTS.find(contract => contract.name === level.name)?.par;
      if (!record || !Number.isInteger(record.moves) || record.moves < 1 || par === undefined) continue;
      save.stars[index] = record.moves <= par ? 3 : record.moves <= par + tune.rules.starSlack ? 2 : 1;
    }
  }
  save.level = Math.min(Math.max(0, save.level), LEVELS.length - 1);
  save.stars = save.stars.slice(0, LEVELS.length);
  if (!Number.isInteger(save.attemptLevel) || save.attemptLevel! < 0 || save.attemptLevel! >= LEVELS.length) delete save.attemptLevel;
  save.tutorialEdition = 3;
  return save;
}

export async function loadPlayerData(): Promise<void> {
  const bridge = getBridge();
  if (bridge) {
    try {
      const [save, sound, legacySave, effects, music] = await bridge.storage.get([
        BRIDGE_SAVE, BRIDGE_SETTINGS, SAVE_KEY, EFFECTS_KEY, MUSIC_KEY,
      ]) as unknown[];
      player.save = migrate(save ?? legacySave);
      const settings = parse<typeof player.sound>(sound);
      player.sound.effects = settings?.effects ?? effects !== 'off';
      player.sound.music = settings?.music ?? music !== 'off';
      canWriteToBridge = true;
      if (save != null) previous.set(BRIDGE_SAVE, JSON.stringify(parse(save)));
      if (sound != null) previous.set(BRIDGE_SETTINGS, JSON.stringify(settings));
      if (save != null || legacySave != null) saveProgress();
      if (sound != null || effects != null || music != null) saveSound();
    } catch (error) {
      // A failed read is different from an empty save. Keep the session playable
      // without replacing possibly existing progress that could not be read.
      console.warn('Kaiten Express could not load player data', error);
    }
  } else if (!isPlaygamaBuild) {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      player.save = migrate(raw);
      if (raw != null) {
        previous.set(SAVE_KEY, raw);
        saveProgress();
      }
      player.sound.effects = localStorage.getItem(EFFECTS_KEY) !== 'off';
      player.sound.music = localStorage.getItem(MUSIC_KEY) !== 'off';
    } catch {
      // Continue when browser persistence is disabled.
    }
  }
}

async function flush(): Promise<void> {
  if (writing || !pending.size) return;
  writing = true;
  const batch = new Map(pending);
  pending.clear();
  try {
    await getBridge()!.storage.set([...batch.keys()], [...batch.values()]);
    for (const [key, value] of batch) previous.set(key, value);
    retry = 0;
  } catch (error) {
    for (const [key, value] of batch) if (!pending.has(key)) pending.set(key, value);
    if (++retry === 1) console.warn('Kaiten Express could not save player data', error);
    if (retry < 3) window.setTimeout(() => void flush(), 500 * retry);
    return;
  } finally {
    writing = false;
  }
  if (pending.size) void flush();
}

function writeBridge(key: string, value: string): void {
  if (!canWriteToBridge || (!writing && !pending.has(key) && previous.get(key) === value)) return;
  pending.set(key, value);
  queueMicrotask(() => void flush());
}

function writeBrowser(key: string, value: string): void {
  if (previous.get(key) === value) return;
  try {
    localStorage.setItem(key, value);
    previous.set(key, value);
  } catch {
    // Continue when browser persistence is disabled.
  }
}

export function saveProgress(): void {
  const json = JSON.stringify(player.save);
  if (isPlaygamaBuild) writeBridge(BRIDGE_SAVE, json);
  else writeBrowser(SAVE_KEY, json);
}

export function saveSound(): void {
  if (isPlaygamaBuild) writeBridge(BRIDGE_SETTINGS, JSON.stringify(player.sound));
  else {
    writeBrowser(EFFECTS_KEY, player.sound.effects ? 'on' : 'off');
    writeBrowser(MUSIC_KEY, player.sound.music ? 'on' : 'off');
  }
}
