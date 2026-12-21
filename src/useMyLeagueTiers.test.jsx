import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useMyLeagueTiers } from './useMyLeagueTiers.js';
import { myTierIn } from './lib/leagueRankings.js';

vi.mock('./lib/leagueRankings.js', () => ({ myTierIn: vi.fn() }));

const leagues = ['a', 'b', 'c', 'd', 'e'].map((league_id) => ({ league_id }));
const asked = () => myTierIn.mock.calls.map(([league]) => league.league_id);

describe('useMyLeagueTiers', () => {
    let pending;

    beforeEach(() => {
        pending = {};
        myTierIn.mockImplementation(
            (league) =>
                new Promise((resolve, reject) => {
                    pending[league.league_id] = { resolve, reject };
                }),
        );
    });
    afterEach(() => vi.clearAllMocks());

    it('asks for nothing until it is enabled', async () => {
        const { rerender } = renderHook((props) => useMyLeagueTiers({ leagues, userId: 'me', ...props }), {
            initialProps: { enabled: false },
        });
        expect(asked()).toEqual([]);

        rerender({ enabled: true });
        expect(asked()).toEqual(['a', 'b']);
    });

    it('ranks two leagues at a time, the one on screen first, and gets through them all', async () => {
        const { result } = renderHook(() => useMyLeagueTiers({ leagues, userId: 'me', activeLeagueId: 'd' }));
        expect(asked()).toEqual(['d', 'a']);

        await act(async () => pending.d.resolve('contender'));
        expect(result.current).toEqual({ d: 'contender' });
        expect(asked()).toEqual(['d', 'a', 'b']);

        // A league that fails gives its place up rather than blocking the rest.
        await act(async () => pending.a.reject(new Error('down')));
        expect(asked()).toEqual(['d', 'a', 'b', 'c']);

        await act(async () => pending.b.resolve(null));
        await act(async () => pending.c.resolve('stuck'));
        await act(async () => pending.e.resolve('rebuilding'));
        await waitFor(() => expect(result.current).toEqual({ d: 'contender', b: null, c: 'stuck', e: 'rebuilding' }));
    });

    it('stops working through the leagues once unmounted', async () => {
        const { unmount } = renderHook(() => useMyLeagueTiers({ leagues, userId: 'me' }));
        unmount();
        await act(async () => pending.a.resolve('contender'));
        expect(asked()).toEqual(['a', 'b']);
    });
});
