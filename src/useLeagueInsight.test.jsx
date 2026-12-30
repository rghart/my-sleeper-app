import { beforeEach, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { clearInsightCache, useLeagueInsight } from './useLeagueInsight.js';

beforeEach(clearInsightCache);

it('asks once for every screen that wants the same league', async () => {
    const fetcher = vi.fn((id) => Promise.resolve({ id }));
    const first = renderHook(() => useLeagueInsight(fetcher, 'L1'));
    expect(first.result.current).toEqual({ data: undefined, loading: true });

    await waitFor(() => expect(first.result.current.data).toEqual({ id: 'L1' }));
    const second = renderHook(() => useLeagueInsight(fetcher, 'L1'));
    await waitFor(() => expect(second.result.current.loading).toBe(false));

    expect(fetcher).toHaveBeenCalledTimes(1);
});

it('never shows one league’s answer under another', async () => {
    const fetcher = vi.fn((id) => Promise.resolve({ id }));
    const { result, rerender } = renderHook(({ id }) => useLeagueInsight(fetcher, id), { initialProps: { id: 'L1' } });
    await waitFor(() => expect(result.current.data).toEqual({ id: 'L1' }));

    rerender({ id: 'L2' });
    expect(result.current).toEqual({ data: undefined, loading: true });
    await waitFor(() => expect(result.current.data).toEqual({ id: 'L2' }));
});

it('tries again after a failure instead of remembering it', async () => {
    const fetcher = vi.fn(() => Promise.resolve(undefined));
    const first = renderHook(() => useLeagueInsight(fetcher, 'L1'));
    await waitFor(() => expect(first.result.current.loading).toBe(false));
    expect(first.result.current.data).toBeUndefined();

    renderHook(() => useLeagueInsight(fetcher, 'L1'));
    expect(fetcher).toHaveBeenCalledTimes(2);
});

it('asks nothing without a league', () => {
    const fetcher = vi.fn(() => Promise.resolve({}));
    const { result } = renderHook(() => useLeagueInsight(fetcher, undefined));
    expect(result.current).toEqual({ data: undefined, loading: false });
    expect(fetcher).not.toHaveBeenCalled();
});
