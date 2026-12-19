import { checkErrors } from './http.js';
import APP_DB_URLS from '../urls.js';

const { ACTIVE_PLAYERS } = APP_DB_URLS;

// The player database is the slowest thing the app loads - several thousand
// players in one response - and it changes once a night, when the backend's
// 3am job pulls Sleeper's dump. So it is the one load worth keeping between
// visits: a copy from yesterday is right about every player but a handful of
// injury tags, and showing it at once while a fresh copy downloads is far
// better than a spinner.
//
// The raw response text is what is stored, not the parsed object. That makes
// "did anything change?" a single string comparison, so a background refresh
// that brings back the same players does not hand the whole app a new object
// and re-render every panel for nothing.

const DB_NAME = 'sleeper-team-assistant';
const STORE = 'player-database';
const KEY = 'active-players';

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

function openDatabase() {
    // No IndexedDB (private mode in some browsers, and the test environment):
    // there is simply no cache, and every load goes to the network.
    if (typeof indexedDB === 'undefined') {
        return Promise.resolve(undefined);
    }
    return new Promise((resolve) => {
        let request;
        try {
            request = indexedDB.open(DB_NAME, 1);
        } catch {
            resolve(undefined);
            return;
        }
        request.onupgradeneeded = () => request.result.createObjectStore(STORE);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(undefined);
        request.onblocked = () => resolve(undefined);
    });
}

/**
 * The cached copy of the player database as `{ text, savedAt }`, or
 * `undefined` when there is none or it cannot be read. Never rejects: a cache
 * that fails is a cache miss, not an error.
 */
export async function readCachedPlayerDatabase() {
    try {
        const db = await openDatabase();
        if (!db) return undefined;
        return await new Promise((resolve) => {
            const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
            request.onsuccess = () => {
                const entry = request.result;
                resolve(entry && typeof entry.text === 'string' ? entry : undefined);
            };
            request.onerror = () => resolve(undefined);
        });
    } catch {
        return undefined;
    }
}

/** Saves the raw response text. Failures are ignored - see readCachedPlayerDatabase. */
export async function writeCachedPlayerDatabase(text) {
    try {
        const db = await openDatabase();
        if (!db) return;
        await new Promise((resolve) => {
            const tx = db.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).put({ text, savedAt: Date.now() }, KEY);
            tx.oncomplete = resolve;
            tx.onerror = resolve;
            tx.onabort = resolve;
        });
    } catch {
        // A full or unavailable disk costs the next visit its head start,
        // nothing more.
    }
}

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

// Where the copy between visits is kept. A parameter of loadPlayerDatabase
// only so tests can stand one in: the test environment has no IndexedDB.
const browserCache = { read: readCachedPlayerDatabase, write: writeCachedPlayerDatabase };

/**
 * The player database, as fast as it can be had.
 *
 * With a cached copy, resolves to that copy straight away and refreshes it in
 * the background; if the fresh copy differs, `onUpdate` is called with it.
 * Without one, resolves once the download (with its retries) finishes, and
 * saves the result for next time. Resolves to `undefined` only when there is
 * no cached copy and every download attempt failed.
 */
export async function loadPlayerDatabase({ onUpdate, cache = browserCache, ...downloadOptions } = {}) {
    const cached = await cache.read();
    const cachedData = cached ? parsePlayerDatabase(cached.text) : undefined;

    const refresh = downloadPlayerDatabase(downloadOptions).then((fresh) => {
        if (!fresh) return undefined;
        if (!cached || fresh.text !== cached.text) {
            cache.write(fresh.text);
        }
        return fresh;
    });

    if (cachedData) {
        refresh.then((fresh) => {
            if (fresh && fresh.text !== cached.text && onUpdate) {
                onUpdate(fresh.data);
            }
        });
        return cachedData;
    }

    const fresh = await refresh;
    return fresh?.data;
}
