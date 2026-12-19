import type Phaser from 'phaser';
import { intents } from '../input/intents';
import { PAD_LAYOUTS, PAD_NAMES } from '../input/padLayouts';
import { loadSave, writeSave } from '../save';
import { changeChannel, channelState, isMuted, play, setMuted } from '../audio/sfx';
import { menuTabs } from '../render/menuArt';
import { CHAT_FACE, CHAT_GOLD, chatButtonFace } from '../render/quickChat';
import { css, metal } from '../render/ui';

// The Controls and Sound tabs of Settings, shared by the main menu and the in-flight menu (owner,
// 17 December 2026: the menu opens during play). Each control is a hit box with what it does; the
// owner scene lays the dialog out again after any hit.

export interface Box { x: number; y: number; w: number; h: number }
export interface Hit extends Box { act: () => void }
export type SettingsTab = 'clan' | 'controls' | 'sound' | 'chat' | 'feedback';

/** Drawing helpers from the scene that owns the dialog, and the dialog's frame. */
export interface PanelKit {
  g: Phaser.GameObjects.Graphics;
  label: (x: number, y: number, s: string, size?: number, colour?: string) => Phaser.GameObjects.Text;
  button: (x: number, y: number, w: number, s: string, on?: boolean) => Box;
  /** Dialog frame: centre x, left and top edges, width and height. */
  x: number;
  left: number;
  top: number;
  w: number;
  h: number;
}

/** Height of the dialog for a tab (the menu's clan tab is 208). */
export function settingsHeight(tab: SettingsTab): number {
  if (tab === 'sound') return 260;
  if (tab === 'clan' || tab === 'feedback') return 208;
  if (tab === 'chat') return 250;
  return intents.touch ? 268 : 282;
}

/** The tab rail: one rail, the active tab opens into the panel below. */
export function settingsTabs<T extends SettingsTab>(k: PanelKit, ids: readonly T[], active: T, pick: (id: T) => void): Hit[] {
  const x0 = k.left + 16, tabW = (k.w - 32) / ids.length;
  menuTabs(k.g, x0, k.top + 56, k.w - 32, 36, ids.length, ids.indexOf(active), k.top + k.h - 12);
  return ids.map((id, i) => {
    const on = active === id, x = x0 + tabW * (i + 0.5);
    k.label(x, k.top + 75, id.toUpperCase(), 13, on ? '#ffffff' : '#8fa2b4').setFontStyle('bold');
    return { id, x, y: k.top + 74, w: tabW, h: 44, act: () => pick(id) };
  });
}

/** Controls: the gamepad layout, the PC steering scheme or the phone fire button, then objective tags. */
export function controlsTab(k: PanelKit): Hit[] {
  const { x, left, top, w } = k, hits: Hit[] = [];
  const objectiveRow = (y: number): void => {
    // Objective tags in flight (owner, 17 December 2026): on by default, switched off here.
    k.label(left + 24, y, 'Objective tags', 12, '#dfe8ff').setOrigin(0, 0.5);
    for (const [i, on] of [true, false].entries())
      hits.push({ ...k.button(left + w - 24 - 74 * (1.5 - i) - 4 * (1 - i), y, 70, on ? 'ON' : 'OFF', (loadSave().objectiveTags !== false) === on), act: () => { writeSave({ objectiveTags: on }); play('tap'); } });
  };
  if (intents.pad) {
    // Gamepad layout (owner, 19 December 2026): Directional by default, or Tank.
    // The controller keeps the controls until it is unplugged or handed back with the last button here
    // (owner, 19 December 2026), so stray keys and taps never take them away mid-fight.
    k.label(x, top + 101, 'Controls', 10, '#9fb5c7');
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    const bw = (w - 40) / (PAD_LAYOUTS.length + 1);
    for (const [i, id] of PAD_LAYOUTS.entries())
      hits.push({ ...k.button(left + 20 + bw * (i + 0.5), top + 135, bw - 6, PAD_NAMES[id].name, intents.padLayout === id), act: () => { intents.setPadLayout(id); play('tap'); } });
    hits.push({ ...k.button(left + 20 + bw * (PAD_LAYOUTS.length + 0.5), top + 135, bw - 6, coarse ? 'TOUCH' : 'KEYBOARD'), act: () => { intents.useDeviceInput(); play('tap'); } });
    k.label(x, top + 182, PAD_NAMES[intents.padLayout].summary + '\nA dash · B mine · Y warp · D-pad level cards', 10, '#9fb5c7').setWordWrapWidth(w - 40).setAlign('center');
    objectiveRow(top + 242);
  } else if (intents.touch) {
    // Phone FIRE button (owner, 6 December 2026): hold, toggle on/off, or auto-fire on a target.
    k.label(x, top + 107, 'Drag to steer. Choose how to fire.', 11, '#9fb5c7');
    const fw = (w - 40) / 3;
    for (const [i, mode] of (['hold', 'toggle', 'auto'] as const).entries())
      hits.push({ ...k.button(left + 20 + fw * (i + 0.5), top + 146, fw - 6, mode.toUpperCase(), intents.fireMode === mode), act: () => { intents.setFireMode(mode); play('tap'); } });
    objectiveRow(top + 228);
    k.label(x, top + 185, intents.fireMode === 'hold' ? 'Hold Fire to shoot. Hold the gauge to accelerate.' : intents.fireMode === 'toggle' ? 'Tap once to start shooting, again to stop.' : 'Shoots when your aim help has a target; hold to force.', 10, '#9fb5c7').setWordWrapWidth(w - 32);
  } else {
    k.label(x, top + 107, 'Steering', 10, '#9fb5c7');
    for (const [i, id] of (['marker', 'craft'] as const).entries())
      hits.push({ ...k.button(x + (i ? 1 : -1) * w * 0.22, top + 135, w * 0.4, id === 'marker' ? 'MOUSE' : 'KEYBOARD', intents.scheme === id), act: () => intents.setScheme(id) });
    k.label(x, top + 166, 'Key hints', 10, '#9fb5c7');
    for (const [i, on] of [true, false].entries())
      hits.push({ ...k.button(x + (i ? 1 : -1) * w * 0.22, top + 194, w * 0.4, on ? 'ON' : 'OFF', (loadSave().keyHints !== false) === on), act: () => writeSave({ keyHints: on }) });
    objectiveRow(top + 242);
  }
  return hits;
}

/** Chat (owner, 18 December 2026): text chat on or off, and muted pilots. */
export function chatTab(k: PanelKit): Hit[] {
  const { x, left, top, w } = k, hits: Hit[] = [], save = loadSave();
  const y = top + 120, enabled = save.chat !== false;
  k.g.fillStyle(CHAT_FACE).fillRoundedRect(left + 16, y - 22, w - 32, 44, 4);
  k.label(left + 27, y, 'Text chat', 13, css(metal.light)).setOrigin(0, .5);
  const toggleW = Math.min(70, (w - 122) / 2);
  for (const [i, on] of [true, false].entries()) {
    const cx = left + w - 24 - toggleW * (1.5 - i) - 4 * (1 - i), active = enabled === on;
    chatButtonFace(k.g, cx - toggleW / 2, y - 17, toggleW, 34, active ? CHAT_GOLD : metal.steel, active);
    k.label(cx, y + 1, on ? 'ON' : 'OFF', 12, active ? css(CHAT_GOLD) : metal.muted).setFontStyle('bold');
    hits.push({ x: cx, y, w: toggleW, h: 44, act: () => { writeSave({ chat: on }); play('tap'); } });
  }
  const muted = save.mutedPilots?.length ?? 0;
  k.label(left + 24, top + 164, muted ? `Muted pilots: ${muted}` : 'No muted pilots', 12, '#dfe8ff').setOrigin(0, 0.5);
  if (muted) hits.push({ ...k.button(left + w - 24 - 72, top + 164, 144, 'UNMUTE ALL'), act: () => { writeSave({ mutedPilots: [] }); play('tap'); } });
  k.label(x, top + 210, 'Text chat works in the Space Tavern and on clan home planets.\nQuick chat stays available. Open CHAT to mute or report a pilot.', 10, '#9fb5c7').setAlign('center').setWordWrapWidth(w - 40);
  return hits;
}

/** Feedback (owner, 18 December 2026): a word on what the note is for and the button that opens the form. */
export function feedbackTab(k: PanelKit, open: () => void): Hit[] {
  k.label(k.x, k.top + 112, 'Found a bug or have an idea? Tell us here.\nNotes go straight to the team.', 11, '#9fb5c7').setAlign('center').setWordWrapWidth(k.w - 40);
  return [{ ...k.button(k.x, k.top + 162, k.w - 40, 'WRITE FEEDBACK', true), act: open }];
}

/** Sound: music and effects levels and mutes, and mute all. */
export function soundTab(k: PanelKit): Hit[] {
  const { x, left, top, w, h } = k, hits: Hit[] = [];
  const gap = Math.min(52, (h - 102) / 3), right = left + w - 16;
  for (const [i, channel] of (['music', 'sfx'] as const).entries()) {
    const { level, muted } = channelState(channel);
    const y = top + 99 + gap * (i + 0.5), center = left + (w - 78) * 0.58;
    const tap = (): void => { if (channel !== 'music') play('tap'); };
    k.label(left + 16, y, channel === 'music' ? 'Music' : 'SFX', 13).setOrigin(0, 0.5);
    k.label(center, y - 5, level + '%', 13, muted ? '#9fb5c7' : '#94e5ff');
    k.g.fillStyle(0x344151).fillRect(center - 24, y + 9, 48, 4);
    k.g.fillStyle(muted ? 0x8794a1 : 0x65daf9).fillRect(center - 24, y + 9, 48 * level / 100, 4);
    for (const action of [-1, 1] as const) hits.push({ ...k.button(center + action * 53, y, 44, action < 0 ? '−' : '+'), act: () => { changeChannel(channel, action); tap(); } });
    hits.push({ ...k.button(right - 36, y, 72, muted ? 'UNMUTE' : 'MUTE', muted), act: () => { changeChannel(channel, 0); tap(); } });
  }
  hits.push({ ...k.button(x, top + 99 + gap * 2.5, w - 32, (isMuted() ? 'UNMUTE ALL' : 'MUTE ALL') + intents.label('   [M]', ''), isMuted()), act: () => { setMuted(!isMuted()); play('tap'); } });
  return hits;
}
