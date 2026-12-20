import { checkErrors } from './http.js';
import APP_DB_URLS from '../urls.js';

const { ACTIVE_PLAYERS } = APP_DB_URLS;

// The player database: every active player, a few thousand of them, in one
// response - the biggest download the app makes. One failed or stalled
// request used to leave the app without it until someone pressed Retry, so
// a download here tries again on its own before giving up.

// Per attempt. Generous, because a phone on a weak signal can legitimately
// take a while for a payload this size - the point is that a request which
// has stalled outright gets abandoned and retried instead of hanging until
// the browser gives up on it minutes later.
const DEFAULT_TIMEOUT_MS = 20000;

// Waits between attempts: the first failure retries after one second, the
// second after three. A blip on the server or the network almost always
// clears within that, which is what the manual Retry button was papering
// over.
const DEFAULT_RETRY_DELAYS_MS = [1000, 3000];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Parses a response body as the player database, or returns undefined. An
// object keyed by player id is the only shape accepted: anything else (an
// error body that slipped through, a truncated download) is treated as a
// failed request rather than adopted as a database with junk in it.
function parsePlayerDatabase(text) {
    try {
        const data = JSON.parse(text);
        if (data && typeof data === 'object' && !Array.isArray(data) && !data.errors) {
            return data;
        }
    } catch {
        // fall through
    }
    return undefined;
}

async function fetchOnce(timeoutMs) {
    const controller = typeof AbortController === 'undefined' ? undefined : new AbortController();
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
    try {
        const response = await fetch(ACTIVE_PLAYERS, controller ? { signal: controller.signal } : undefined).then(
            checkErrors,
        );
        const text = await response.text();
        const data = parsePlayerDatabase(text);
        if (!data) throw new Error('Player database response was not a player map');
        return { text, data };
    } finally {
        if (timer) clearTimeout(timer);
    }
}

/**
 * Downloads the player database, retrying a failed or stalled attempt on its
 * own before giving up. Resolves to `{ text, data }`, or `undefined` once
 * every attempt has failed - this module never rejects, matching the
 * resolve-to-undefined contract in sleeperApi.js.
 */
export async function downloadPlayerDatabase({
    timeoutMs = DEFAULT_TIMEOUT_MS,
    retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
} = {}) {
    for (let attempt = 0; ; attempt++) {
        try {
            return await fetchOnce(timeoutMs);
        } catch (error) {
            if (attempt >= retryDelaysMs.length) {
                console.error('Error loading the player database:', error);
                return undefined;
            }
            console.warn(`Player database request failed (attempt ${attempt + 1}), retrying:`, error);
            await sleep(retryDelaysMs[attempt]);
        }
    }
}
