import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { downloadPlayerDatabase, loadPlayerDatabase } from './playerDatabase.js';

const PLAYERS = { 4046: { player_id: '4046', search_last_name: 'mahomes' } };

const textResponse = (body, init = {}) =>
    Promise.resolve({
        ok: init.ok ?? true,
        status: init.status ?? 200,
        statusText: init.statusText ?? 'OK',
        text: () => Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)),
    });

const NO_WAIT = { retryDelaysMs: [0, 0] };

describe('playerDatabase', () => {
    beforeEach(() => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('downloadPlayerDatabase', () => {
        it('returns the player database on success', async () => {
            global.fetch = vi.fn(() => textResponse(PLAYERS));
            const result = await downloadPlayerDatabase(NO_WAIT);
            expect(result.data).toMatchObject({ 4046: { search_last_name: 'mahomes' } });
            expect(global.fetch).toHaveBeenCalledTimes(1);
        });

        // The case the manual Retry button existed for: one bad response, and
        // the next one fine. It should never reach the person.
        it('retries a failed request on its own', async () => {
            global.fetch = vi
                .fn()
                .mockImplementationOnce(() => Promise.reject(new Error('connection reset')))
                .mockImplementationOnce(() => textResponse({ errors: { detail: 'x' } }, { ok: false, status: 503 }))
                .mockImplementation(() => textResponse(PLAYERS));
            const result = await downloadPlayerDatabase(NO_WAIT);
            expect(result.data).toMatchObject(PLAYERS);
            expect(global.fetch).toHaveBeenCalledTimes(3);
        });

        it('resolves to undefined rather than rejecting once every attempt fails', async () => {
            global.fetch = vi.fn(() => Promise.reject(new Error('offline')));
            await expect(downloadPlayerDatabase(NO_WAIT)).resolves.toBeUndefined();
            expect(global.fetch).toHaveBeenCalledTimes(3);
        });

        // An error body served with an error status must not be adopted as a
        // player database - every rank-list line would then come back
        // unmatched and the miss list would blame the file.
        it('treats an error body as a failure, not as data', async () => {
            global.fetch = vi.fn(() =>
                textResponse({ errors: { detail: 'Not Found' } }, { ok: false, status: 404, statusText: 'Not Found' }),
            );
            await expect(downloadPlayerDatabase({ retryDelaysMs: [] })).resolves.toBeUndefined();
        });

        it('treats a truncated body as a failure and retries it', async () => {
            global.fetch = vi
                .fn()
                .mockImplementationOnce(() => textResponse('{"4046": {"player_id": "40'))
                .mockImplementation(() => textResponse(PLAYERS));
            const result = await downloadPlayerDatabase(NO_WAIT);
            expect(result.data).toMatchObject(PLAYERS);
        });

        it('abandons a stalled request and tries again', async () => {
            global.fetch = vi
                .fn()
                .mockImplementationOnce(
                    (url, { signal }) =>
                        new Promise((_, reject) =>
                            signal.addEventListener('abort', () => reject(new Error('aborted'))),
                        ),
                )
                .mockImplementation(() => textResponse(PLAYERS));
            const result = await downloadPlayerDatabase({ timeoutMs: 10, retryDelaysMs: [0] });
            expect(result.data).toMatchObject(PLAYERS);
            expect(global.fetch).toHaveBeenCalledTimes(2);
        });
    });

    // The test environment has no IndexedDB, so these cover the no-cache path:
    // the app must behave exactly as it did before caching existed.
    describe('loadPlayerDatabase without a cache', () => {
        it('resolves to the downloaded database', async () => {
            global.fetch = vi.fn(() => textResponse(PLAYERS));
            expect(await loadPlayerDatabase(NO_WAIT)).toMatchObject(PLAYERS);
        });

        it('resolves to undefined when the download fails', async () => {
            global.fetch = vi.fn(() => Promise.reject(new Error('offline')));
            await expect(loadPlayerDatabase(NO_WAIT)).resolves.toBeUndefined();
        });
    });

    describe('loadPlayerDatabase with a cached copy', () => {
        const memoryCache = (text) => ({
            read: vi.fn(() => Promise.resolve(text === undefined ? undefined : { text, savedAt: 0 })),
            write: vi.fn(() => Promise.resolve()),
        });
        const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

        it('resolves to the cached copy without waiting for the network', async () => {
            let finishDownload;
            global.fetch = vi.fn(() => new Promise((resolve) => (finishDownload = resolve)));
            const cache = memoryCache(JSON.stringify(PLAYERS));

            expect(await loadPlayerDatabase({ cache, ...NO_WAIT })).toMatchObject(PLAYERS);
            finishDownload(textResponse(PLAYERS));
        });

        it('hands over a fresh copy when the refresh brings back something different', async () => {
            const updated = { 4046: { player_id: '4046', search_last_name: 'mahomes', injury_status: 'Q' } };
            global.fetch = vi.fn(() => textResponse(updated));
            const cache = memoryCache(JSON.stringify(PLAYERS));
            const onUpdate = vi.fn();

            await loadPlayerDatabase({ cache, onUpdate, ...NO_WAIT });
            await flush();
            await flush();

            expect(onUpdate).toHaveBeenCalledWith(updated);
            expect(cache.write).toHaveBeenCalledWith(JSON.stringify(updated));
        });

        // Most refreshes find nothing new. Handing the app an identical but new
        // object would re-render every panel that reads the database for nothing.
        it('stays quiet when the refresh brings back the same players', async () => {
            global.fetch = vi.fn(() => textResponse(PLAYERS));
            const cache = memoryCache(JSON.stringify(PLAYERS));
            const onUpdate = vi.fn();

            await loadPlayerDatabase({ cache, onUpdate, ...NO_WAIT });
            await flush();
            await flush();

            expect(onUpdate).not.toHaveBeenCalled();
            expect(cache.write).not.toHaveBeenCalled();
        });

        it('keeps the cached copy when the refresh fails', async () => {
            global.fetch = vi.fn(() => Promise.reject(new Error('offline')));
            const cache = memoryCache(JSON.stringify(PLAYERS));
            const onUpdate = vi.fn();

            expect(await loadPlayerDatabase({ cache, onUpdate, ...NO_WAIT })).toMatchObject(PLAYERS);
            await flush();
            expect(onUpdate).not.toHaveBeenCalled();
        });

        it('ignores an unreadable cached copy and downloads instead', async () => {
            global.fetch = vi.fn(() => textResponse(PLAYERS));
            const cache = memoryCache('not json');
            expect(await loadPlayerDatabase({ cache, ...NO_WAIT })).toMatchObject(PLAYERS);
            expect(cache.write).toHaveBeenCalledWith(JSON.stringify(PLAYERS));
        });
    });
});
