// Warfield server: a Worker that routes /ws to the one live war (a Durable Object). Milestone 1 has
// a single war on the Downtown + Civic Plaza map; everyone who opens the game joins it.
//   GET /health  -> "ok"
//   GET /status  -> { players, humans, round, tickets }
//   GET /ws      -> WebSocket into the war
export { WarRoom } from './room';

interface RoomStub { fetch(request: Request): Promise<Response> }
interface RoomNamespace { idFromName(name: string): unknown; get(id: unknown, options?: { locationHint?: string }): RoomStub }
interface Env { WAR_ROOMS: RoomNamespace }

/** Players are in Singapore for now (same placement as Steroids-Alpha): the war runs in Asia-Pacific. */
const ROOM_REGION = 'apac';
const WAR_NAME = 'war:downtown-civic:sg';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === '/health') return new Response('ok', { headers: CORS });
    if (path === '/ws' || path === '/status') {
      const stub = env.WAR_ROOMS.get(env.WAR_ROOMS.idFromName(WAR_NAME), { locationHint: ROOM_REGION });
      return stub.fetch(request);
    }
    return new Response('Warfield server', { status: 404, headers: CORS });
  },
};
