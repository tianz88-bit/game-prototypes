// Static release of the permanent sushi branch. Art stays outside Git.
import { createHash } from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { generateVersionStamps } from './generate-versions.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [requested = 'dist/densha-sushi', ...args] = process.argv.slice(2);
const isPlaygama = args.includes('--playgama');
const qa = args.includes('--qa');
const musicIndex = args.indexOf('--music');
const musicPath = musicIndex < 0 ? undefined : args[musicIndex + 1];
const out = path.resolve(root, requested);
const dist = path.join(root, 'dist');
if (!out.startsWith(dist + path.sep)) throw Error('Public output must stay inside this checkout\'s dist directory');
if (isPlaygama && !musicPath) throw Error('Pass --music <directory> containing cleared gameplay-loop.ogg and gameplay-loop.mp3');
const gameRoot = path.join(root, 'prototypes/densha-domino');
const publicDir = path.join(root, 'public/prototypes/densha-domino');
const assetRoot = path.join(publicDir, 'assets');
const manifest = JSON.parse(fs.readFileSync(path.join(assetRoot, 'manifest.json'), 'utf8'));
const catalog = JSON.parse(fs.readFileSync(path.join(gameRoot, 'art-sets.json'), 'utf8'));
const required = new Set([...Object.values(catalog.shared), ...Object.values(catalog.sets).flatMap(set => Object.values(set))]);
for (const file of required) {
  if (!manifest.some(entry => entry.path === file)) throw Error('Missing art-set asset: ' + file);
}

const plugins = [];
if (isPlaygama) {
  const { default: playgamaBridge } = await import('@playgama/bridge/vite');
  plugins.push(playgamaBridge({ mode: 'local' }));
}

const assets = new Map();
if (isPlaygama) {
  for (const name of Object.values(catalog.optional)) if (manifest.some(entry => entry.path === name)) required.add(name);
  for (const name of ['tap', 'bonk', 'clack', 'exit', 'reward', 'star', 'stop', 'whoosh', 'win']) {
    for (const extension of ['mp3', 'ogg']) required.add('loose/sfx-' + name + '.' + extension);
  }
  for (const name of required) assets.set(name, fs.readFileSync(path.join(assetRoot, name)));
  for (const extension of ['mp3', 'ogg']) {
    const gameplay = 'gameplay-loop.' + extension;
    assets.set('loose/' + gameplay, fs.readFileSync(path.join(musicPath, gameplay)));
    const title = 'title-loop.' + extension;
    const titlePath = path.join(musicPath, title);
    if (fs.existsSync(titlePath)) assets.set('loose/' + title, fs.readFileSync(titlePath));
  }
}

generateVersionStamps(root);
await build({
  configFile: false, root: gameRoot, base: './', publicDir: isPlaygama ? false : publicDir, plugins,
  define: {
    'import.meta.env.VITE_KAITEN_PLAYGAMA': JSON.stringify(isPlaygama ? '1' : '0'),
    'import.meta.env.VITE_KAITEN_QA': JSON.stringify(qa ? '1' : '0'),
  },
  build: { outDir: out, emptyOutDir: true },
});

if (isPlaygama) {
  const outputAssets = path.join(out, 'assets');
  const entries = [];
  for (const [name, data] of assets) {
    const dest = path.join(outputAssets, name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data);
    entries.push({ path: name, hash: createHash('sha256').update(data).digest('hex') });
  }
  fs.writeFileSync(path.join(outputAssets, 'manifest.json'), JSON.stringify(entries, null, 2));
  fs.copyFileSync(path.join(gameRoot, 'playgama-bridge-config.json'), path.join(out, 'playgama-bridge-config.json'));
  const licenses = path.join(out, 'licenses');
  fs.mkdirSync(licenses);
  fs.copyFileSync(path.join(root, 'node_modules/@playgama/bridge/LICENSE'), path.join(licenses, 'playgama-bridge.txt'));
  fs.copyFileSync(path.join(root, 'node_modules/phaser/LICENSE.md'), path.join(licenses, 'phaser.txt'));
  fs.copyFileSync(path.join(gameRoot, 'src/fonts/OFL.txt'), path.join(licenses, 'nunito.txt'));
  fs.copyFileSync(path.join(musicPath, 'LICENSE.txt'), path.join(licenses, 'music.txt'));
  fs.writeFileSync(path.join(licenses, 'sound-effects.txt'), 'Kenney Interface Sounds (CC0 1.0)\nhttps://kenney.nl/assets/interface-sounds\n');
}

console.log((isPlaygama ? 'Playgama' : 'Standalone sushi') + ' game ready: ' + out);

