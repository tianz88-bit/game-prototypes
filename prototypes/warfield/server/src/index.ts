// Warfield server: a Worker that routes each multiplayer room to its own Durable Object. A room is
// named by a 4-letter code; the first player to connect creates it, and it runs a full campaign of
// its own. It shuts itself down (state deleted) 30 s after its last human leaves (room.ts).
//   GET /health              -> "ok"
//   GET /room/<CODE>/status  -> { players, round, tickets, campaign, bots }
//   GET /room/<CODE>/ws      -> WebSocket into that room (?bots=0|1 sets bots when it creates it)
export { WarRoom } from './room';

interface RoomStub { fetch(request: Request): Promise<Response> }
interface RoomNamespace { idFromName(name: string): unknown; get(id: unknown, options?: { locationHint?: string }): RoomStub }
interface Env { WAR_ROOMS: RoomNamespace }

/** Players are in Singapore for now (same placement as Steroids-Alpha): rooms run in Asia-Pacific. */
const ROOM_REGION = 'apac';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === '/health') return new Response('ok', { headers: CORS });
    const m = /^\/room\/([A-Za-z]{4})\/(ws|status)$/.exec(path);
    if (m) {
      const stub = env.WAR_ROOMS.get(env.WAR_ROOMS.idFromName(`room:${m[1].toUpperCase()}`), { locationHint: ROOM_REGION });
      return stub.fetch(request);
    }
    return new Response('Warfield server', { status: 404, headers: CORS });
  },
};
