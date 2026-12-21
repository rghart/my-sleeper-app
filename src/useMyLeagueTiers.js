import { useEffect, useRef, useState } from 'react';
import { myTierIn } from './lib/leagueRankings.js';

// How many leagues are ranked at once. Each one is worked out live by a small
// server that is also answering whatever screen you are on, and asking for
// every league together held those requests up behind the menu's labels.
const CONCURRENCY = 2;

// Your power-rankings tier in every league you are in, for the menu and the
// league switcher. `{ [league_id]: tier | null }`, filled in as each league
// resolves; a league still loading is simply absent.
//
// The backend ranks each league, so this needs nothing but the leagues and
// who you are - it used to wait for the player database, because ranking in
// the browser needed positions to build lineups.
//
// `enabled` holds the lookups back while something more urgent is loading.
// The league on screen (`activeLeagueId`) is ranked first.
export function useMyLeagueTiers({ leagues, userId, activeLeagueId, enabled = true }) {
    const [tiers, setTiers] = useState({});

    const ready = Boolean(userId) && enabled;
    // A ref, not an effect dependency: switching leagues should not restart
    // the queue, only a fresh run should start from the league on screen.
    const activeLeagueRef = useRef(activeLeagueId);
    useEffect(() => {
        activeLeagueRef.current = activeLeagueId;
    }, [activeLeagueId]);

    // A string, so a fresh-but-identical league list from a re-render does
    // not refetch everything.
    const leagueKey = (leagues ?? []).map((league) => league.league_id).join(',');

    useEffect(() => {
        if (!ready || !leagueKey) return undefined;
        let cancelled = false;

        const isActive = (league) => league.league_id === activeLeagueRef.current;
        const queue = [...leagues.filter(isActive), ...leagues.filter((league) => !isActive(league))];

        const work = async () => {
            while (!cancelled && queue.length > 0) {
                const league = queue.shift();
                const tier = await myTierIn(league, { userId }).catch(() => undefined);
                // Nothing to record when it could not be worked out; the
                // chip is simply absent, and the next run tries again.
                if (!cancelled && tier !== undefined) {
                    setTiers((current) => ({ ...current, [league.league_id]: tier }));
                }
            }
        };
        for (let i = 0; i < CONCURRENCY; i++) work();

        return () => {
            cancelled = true;
        };
        // `leagues` is read through leagueKey; its identity changes on every
        // league load without its contents changing.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ready, leagueKey, userId]);

    return tiers;
}
