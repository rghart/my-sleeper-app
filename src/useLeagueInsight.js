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
    if (!cache.has(fetcher)) cache.set(fetcher, new Map());
    const leagues = cache.get(fetcher);
    const held = leagues.get(leagueID);
    if (held && Date.now() - held.at < KEEP_MS) return held.request;

    const request = fetcher(leagueID).then((body) => {
        if (!body && leagues.get(leagueID)?.request === request) leagues.delete(leagueID);
        return body;
    });
    leagues.set(leagueID, { request, at: Date.now() });
    return request;
};

/**
 * `{ data, loading }` for `fetcher(leagueID)`, one of sleeperApi.js's league
 * fetches. `data` is undefined while loading and when the request failed.
 */
export function useLeagueInsight(fetcher, leagueID) {
    const [result, setResult] = useState({ leagueID: null, data: undefined });

    useEffect(() => {
        if (!leagueID) return undefined;
        let cancelled = false;
        load(fetcher, leagueID).then((data) => {
            if (!cancelled) setResult({ leagueID, data });
        });
        return () => {
            cancelled = true;
        };
    }, [fetcher, leagueID]);

    // A result for the league before this one is not this league's answer.
    const settled = result.leagueID === leagueID;
    return { data: settled ? result.data : undefined, loading: Boolean(leagueID) && !settled };
}
