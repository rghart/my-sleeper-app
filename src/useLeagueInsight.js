import { useEffect, useState } from 'react';

// One league-wide response, shared by every screen that reads it. The player
// card, Movers and Trades all want the same signals, and without this each
// visit to a tab would ask the server for them again.
//
// Ten minutes, because the data behind it changes once a day. A failure is
// not kept, so reopening the screen is a retry.
const KEEP_MS = 10 * 60 * 1000;
const cache = new Map();

/** Tests share this module's cache; clear it between them. */
export const clearInsightCache = () => cache.clear();

const load = (fetcher, leagueID) => {
    const key = `${fetcher.name}:${leagueID}`;
    const held = cache.get(key);
    if (held && Date.now() - held.at < KEEP_MS) return held.request;

    const request = fetcher(leagueID).then((body) => {
        if (!body && cache.get(key)?.request === request) cache.delete(key);
        return body;
    });
    cache.set(key, { request, at: Date.now() });
    return request;
};

/**
 * `{ data, loading }` for `fetcher(leagueID)`, one of sleeperApi.js's league
 * fetches. `data` is undefined while loading and when the request failed.
 */
export function useLeagueInsight(fetcher, leagueID) {
    const [result, setResult] = useState({ key: null, data: undefined });
    const key = leagueID ? `${fetcher.name}:${leagueID}` : null;

    useEffect(() => {
        if (!leagueID) return undefined;
        let cancelled = false;
        load(fetcher, leagueID).then((data) => {
            if (!cancelled) setResult({ key, data });
        });
        return () => {
            cancelled = true;
        };
    }, [fetcher, leagueID, key]);

    // A result for the league before this one is not this league's answer.
    const settled = result.key === key;
    return { data: settled ? result.data : undefined, loading: key !== null && !settled };
}
