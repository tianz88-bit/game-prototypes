// Warfield live server usage, from Cloudflare's GraphQL analytics. Prints a Markdown report.
//   CF_TOKEN, CF_ACCOUNT  Cloudflare API token and account id (the Worker deploy secrets)
//   DAYS                  how far back to look (default 30; shorter windows are tried if refused)
// Worker requests are mostly game connections (/ws); deploy health checks add a few. The war's
// Durable Object receives one input message per connected player per tick (20 a second), so its
// inbound WebSocket message count gives connected player-minutes.
const token = process.env.CF_TOKEN, account = process.env.CF_ACCOUNT;
const SCRIPT = 'warfield-server';
const INPUTS_PER_SECOND = 20;
if (!token || !account) { console.log('Usage report skipped: Cloudflare secrets are not set.'); process.exit(0); }

async function gql(query, variables) {
  const r = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const j = await r.json();
  if (j.errors?.length) throw new Error(j.errors.map((e) => e.message).join('; '));
  return j.data.viewer.accounts[0];
}

const WORKER = `query($a: string!, $s: string!, $t0: Time!, $t1: Time!) { viewer { accounts(filter: {accountTag: $a}) {
  rows: workersInvocationsAdaptive(limit: 10000, filter: {scriptName: $s, datetime_geq: $t0, datetime_leq: $t1}) {
    sum { requests errors } dimensions { datetimeHour } } } } }`;
const DO = `query($a: string!, $n: string!, $t0: Time!, $t1: Time!) { viewer { accounts(filter: {accountTag: $a}) {
  rows: durableObjectsPeriodicGroups(limit: 10000, filter: {namespaceId: $n, datetimeHour_geq: $t0, datetimeHour_leq: $t1}) {
    sum { inboundWebsocketMsgCount activeTime } dimensions { datetimeHour } } } } }`;

/** Try the window, then shorter ones (plans limit how far back analytics go). */
async function fetchRows(query, extra) {
  let last;
  for (const days of [Number(process.env.DAYS) || 30, 14, 7, 3, 1]) {
    const t1 = new Date(), t0 = new Date(t1.getTime() - days * 864e5);
    try {
      const acc = await gql(query, { a: account, t0: t0.toISOString(), t1: t1.toISOString(), ...extra });
      return { days, rows: acc?.rows ?? [] };
    } catch (e) { last = e; }
  }
  throw last;
}

const out = [];
const p = (s = '') => out.push(s);
const sgt = (iso) => new Date(new Date(iso).getTime() + 8 * 3600e3); // Singapore time (UTC+8)
p('## Warfield live server usage');
p();
p(`Generated ${new Date().toISOString()} (times below in Singapore time, UTC+8).`);

try {
  const { days, rows } = await fetchRows(WORKER, { s: SCRIPT });
  const byDay = new Map(), byHour = new Array(24).fill(0);
  let total = 0, errors = 0, activeHours = 0;
  for (const r of rows) {
    const t = sgt(r.dimensions.datetimeHour), n = r.sum.requests;
    const day = t.toISOString().slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + n);
    byHour[t.getUTCHours()] += n;
    total += n; errors += r.sum.errors;
    if (n > 0) activeHours++;
  }
  p();
  p(`### Worker requests, last ${days} days`);
  p();
  p(`${total} requests (${errors} errors), in ${activeHours} hours with any traffic, on ${byDay.size} days.`);
  p();
  p('| Day | Requests |');
  p('|---|---|');
  for (const [d, n] of [...byDay].sort()) p(`| ${d} | ${n} |`);
  p();
  p('| Hour of day | Requests |');
  p('|---|---|');
  byHour.forEach((n, h) => { if (n) p(`| ${String(h).padStart(2, '0')}:00 | ${n} |`); });
} catch (e) {
  p();
  p(`Worker request analytics unavailable: ${e.message}`);
}

/** The war's Durable Object namespace (other prototypes' servers share the account). */
async function warNamespace() {
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/workers/durable_objects/namespaces?per_page=100`, { headers: { Authorization: `Bearer ${token}` } });
  const j = await r.json();
  if (!j.success) throw new Error(j.errors?.map((e) => e.message).join('; ') || `HTTP ${r.status}`);
  const ns = j.result.find((n) => n.script === SCRIPT && n.class === 'WarRoom');
  if (!ns) throw new Error('no WarRoom namespace for warfield-server');
  return ns.id;
}

try {
  const { days, rows } = await fetchRows(DO, { n: await warNamespace() });
  const byDay = new Map();
  let msgs = 0, active = 0;
  for (const r of rows) {
    const day = sgt(r.dimensions.datetimeHour).toISOString().slice(0, 10);
    const m = r.sum.inboundWebsocketMsgCount ?? 0;
    byDay.set(day, (byDay.get(day) ?? 0) + m);
    msgs += m; active += r.sum.activeTime ?? 0;
  }
  const mins = (m) => (m / INPUTS_PER_SECOND / 60).toFixed(1);
  p();
  p(`### Live war (Durable Object), last ${days} days`);
  p();
  p(`About ${mins(msgs)} connected player-minutes (${msgs} input messages at ${INPUTS_PER_SECOND} a second). ` +
    `The war was running for ${(active / 1e6 / 3600).toFixed(2)} hours in all (it ticks only while someone is connected).`);
  p();
  p('| Day | Player-minutes |');
  p('|---|---|');
  for (const [d, m] of [...byDay].sort()) if (m) p(`| ${d} | ${mins(m)} |`);
} catch (e) {
  p();
  p(`Durable Object analytics unavailable: ${e.message}`);
}

console.log(out.join('\n'));
