// Where the client talks to, and how it names itself to the server (CLIENT_BRIEF "API client").

export const STAGING_API = 'https://prospectors-server-staging.tianz-88.workers.dev';

const params = new URLSearchParams(location.search);

/** API base: ?api= override (local testing), else the build-time value, else staging. Never set in a scene. */
export const API_BASE = (params.get('api') ?? (import.meta.env.VITE_PROSPECTORS_API as string | undefined) ?? STAGING_API).replace(/\/+$/, '');

/** Sent as X-Client-Version; the server's min/current versions gate it. Bump with each client release. */
export const CLIENT_VERSION = '0.1.0';
export const PLATFORM = 'web';

/** Staging/dev tools (debug panel) are offered only when the API is not production. */
export const NON_PROD_API = API_BASE === STAGING_API || /localhost|127\.0\.0\.1|staging/.test(API_BASE);

export const DEBUG = params.get('debug') === '1';

/** Logical portrait canvas. Layout math stays in this space; the buffer is scaled by PIXEL_RATIO. */
export const WIDTH = 390;
export const HEIGHT = 844;
