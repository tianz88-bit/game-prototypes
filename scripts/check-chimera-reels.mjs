// Thin launcher for scripts/check-chimera-reels.ts, loaded through Vite SSR
// (bundler-resolved TS imports, as the game uses) so no TS runner is needed.
import { createServer } from 'vite';

const server = await createServer({
  root: process.cwd(),
  configFile: false,
  logLevel: 'warn',
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
});

try {
  const mod = await server.ssrLoadModule('/scripts/check-chimera-reels.ts');
  await mod.main();
} finally {
  await server.close();
}
