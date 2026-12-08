// Shared by the Prospectors server test and local server: bundles the Worker with esbuild and
// provides a D1-shaped wrapper over node:sqlite with every migration applied in order.
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const serverDir = path.join(root, 'prototypes/prospectors/server');

export async function loadServer() {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'prospectors-'));
  const src = (f) => JSON.stringify(path.join(serverDir, 'src', f));
  const entry = `export { handle } from ${src('index.ts')};
export { runCron } from ${src('cron.ts')};
export { invalidateConfig, rolloutBucket } from ${src('config.ts')};
export { generateBoard, resolveRoll } from ${src('dig.ts')};
export { Rng } from ${src('util.ts')};`;
  await build({ stdin: { contents: entry, resolveDir: serverDir, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: path.join(tmp, 'server.mjs'), logLevel: 'silent' });
  const mod = await import(pathToFileURL(path.join(tmp, 'server.mjs')).href);
  rmSync(tmp, { recursive: true, force: true });
  return mod;
}

/** A D1-shaped wrapper over node:sqlite (in memory, or a file), migrations applied on a new database. */
export function d1(file = ':memory:') {
  const db = new DatabaseSync(file);
  const fresh = !db.prepare("SELECT name FROM sqlite_master WHERE name = 'accounts'").get();
  if (fresh) {
    const dir = path.join(serverDir, 'migrations');
    for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) db.exec(readFileSync(path.join(dir, f), 'utf8'));
  }
  const norm = (v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);
  const stmt = (sql, args = []) => ({
    bind: (...v) => stmt(sql, v.map(norm)),
    first: async () => db.prepare(sql).get(...args) ?? null,
    run: async () => {
      const r = db.prepare(sql).run(...args);
      return { meta: { changes: Number(r.changes) } };
    },
    all: async () => ({ results: db.prepare(sql).all(...args) }),
  });
  // D1 runs a batch as one transaction.
  return {
    raw: db,
    prepare: (sql) => stmt(sql),
    batch: async (list) => {
      db.exec('BEGIN');
      try {
        const out = [];
        for (const st of list) out.push(await st.run());
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}
