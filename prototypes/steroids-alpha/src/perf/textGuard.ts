import Phaser from 'phaser';

// Phaser redraws a Text's canvas and uploads it to the GPU again on every setColor, setAlign,
// setWordWrapWidth (and a few more) call, even when the value is the one it already has. The HUD
// sets these each frame, which cost about 8 texture uploads a frame while just flying (speed check,
// 19 December 2026). This makes those setters skip the redraw when nothing changes. setText,
// setFontSize, setFontFamily, setFontStyle and setStroke already check in Phaser 3.90.

type Style = Phaser.GameObjects.TextStyle & Record<string, unknown>;
type Setter = (this: Style, ...a: unknown[]) => unknown;

/** Each setter, and the style fields its arguments land in (after the setter's own defaults). */
const GUARDED: [name: string, fields: string[], defaults?: (s: Style, a: unknown[]) => unknown[]][] = [
  ['setColor', ['color']],
  ['setFill', ['color']],
  ['setBackgroundColor', ['backgroundColor']],
  ['setResolution', ['resolution']],
  ['setAlign', ['align'], (_s, a) => [a[0] ?? 'left']],
  ['setMaxLines', ['maxLines'], (_s, a) => [a[0] ?? 0]],
  ['setFixedSize', ['fixedWidth', 'fixedHeight']],
  ['setWordWrapWidth', ['wordWrapWidth', 'wordWrapUseAdvanced'], (_s, a) => [a[0], a[1] ?? false]],
  ['setShadowColor', ['shadowColor'], (_s, a) => [a[0] ?? '#000']],
  ['setShadowBlur', ['shadowBlur'], (_s, a) => [a[0] ?? 0]],
  ['setShadowStroke', ['shadowStroke']],
  ['setShadowFill', ['shadowFill']],
  ['setShadowOffset', ['shadowOffsetX', 'shadowOffsetY'], (_s, a) => [a[0] ?? 0, a[1] ?? a[0] ?? 0]],
];

let installed = false;

/** Install once at boot, before any scene draws. */
export function installTextGuard(): void {
  if (installed) return;
  installed = true;
  const proto = Phaser.GameObjects.TextStyle.prototype as unknown as Record<string, Setter>;
  for (const [name, fields, defaults] of GUARDED) {
    const orig = proto[name];
    if (typeof orig !== 'function') continue;
    proto[name] = function (this: Style, ...a: unknown[]) {
      const v = defaults ? defaults(this, a) : a;
      // An undefined argument is left to Phaser (some setters treat it as "keep" or "reset").
      if (fields.every((f, i) => v[i] !== undefined && this[f] === v[i])) return this.parent;
      return orig.apply(this, a);
    };
  }
}
