// Tweakpane panel for tune.json, shown only with ?debug=1 (production too). Edits apply live to the
// offline war; online, the server's copy of the values is the one that counts.
import { Pane } from 'tweakpane';
import defaults from '../../tune.json';
import { TUNE } from '../../sim/tune';

type Bag = Record<string, unknown>;

function rangeFor(def: number): { min: number; max: number; step: number } {
  const isInt = Number.isInteger(def);
  const max = def === 0 ? 10 : Math.abs(def) * 4;
  return { min: def < 0 ? -max : 0, max: isInt ? Math.max(10, max) : Math.max(1, max), step: isInt ? 1 : 0.01 };
}

interface Container {
  addBinding: (obj: Bag, key: string, opts: object) => unknown;
  addFolder: (opts: { title: string; expanded: boolean }) => Container;
}

function addGroup(parent: Container, obj: Bag, defs: Bag) {
  for (const key of Object.keys(obj)) {
    const v = obj[key];
    if (typeof v === 'number') parent.addBinding(obj, key, { ...rangeFor(defs[key] as number), label: key });
    else if (v && typeof v === 'object') addGroup(parent.addFolder({ title: key, expanded: false }), v as Bag, defs[key] as Bag);
  }
}

/** Live performance numbers shown read-only at the top of the panel. */
/** `worstMs`: the slowest frame in the last half second; `hitchesPerSec`: frames over 25 ms. */
export interface PerfStats { fps: number; frameMs: number; worstMs: number; hitchesPerSec: number; renderScale: number; hudRedrawsPerSec: number; drawCalls: number; triangles: number }

export function mountDebugPanel(onRestart: () => void, onSelfDestruct: () => void, perf?: PerfStats) {
  if (new URLSearchParams(location.search).get('debug') !== '1') return;
  const pane = new Pane({ title: 'Warfield tune', expanded: false });
  // Left side, under the campaign strip, so it never covers the HUD's vehicle row or menu button.
  const host = pane.element.parentElement;
  if (host) Object.assign(host.style, { left: '8px', right: 'auto', top: '74px', width: '280px' });
  if (perf) {
    const f = (pane as unknown as Container).addFolder({ title: 'performance', expanded: true });
    for (const key of Object.keys(perf)) f.addBinding(perf as unknown as Bag, key, { readonly: true, label: key, format: (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(2)) });
  }
  pane.addButton({ title: 'Restart offline round' }).on('click', onRestart);
  pane.addButton({ title: 'Destroy my vehicle (offline)' }).on('click', onSelfDestruct);
  pane.addButton({ title: 'Copy JSON' }).on('click', () => {
    void navigator.clipboard.writeText(JSON.stringify(TUNE, null, 2));
  });
  addGroup(pane as unknown as Container, TUNE as unknown as Bag, defaults as unknown as Bag);
}
