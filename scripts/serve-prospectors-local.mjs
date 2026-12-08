// Runs the Prospectors Worker locally on Node (no wrangler needed) against a SQLite file shaped
// like D1, with the 15-minute cron. ENVIRONMENT=dev, so the staging console and tools are on.
// Run: node --no-warnings scripts/serve-prospectors-local.mjs [port] [db-file]
import http from 'node:http';
import { d1, loadServer } from './prospectors-local.mjs';

const port = Number(process.argv[2] ?? 8787);
const file = process.argv[3] ?? ':memory:';
const S = await loadServer();
const env = { DB: d1(file), ENVIRONMENT: 'dev', DEPLOY_VERSION: 'local' };

http
  .createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const request = new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body });
    const response = await S.handle(request, env);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  })
  .listen(port, () => console.log(`Prospectors server on http://localhost:${port} (db: ${file})`));
setInterval(() => S.runCron(env, Date.now()).catch((e) => console.error('cron', e)), 15 * 60_000);
