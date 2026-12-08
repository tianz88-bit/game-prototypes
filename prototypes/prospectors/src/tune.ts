// Display constants only (sizes, timings, sounds). Game tuning comes from the server's config.
import raw from '../tune.json';

export type Tune = typeof raw;
export const tuneDefaults: Tune = raw;
/** Live copy the debug panel edits in place. */
export const tune: Tune = JSON.parse(JSON.stringify(raw)) as Tune;
