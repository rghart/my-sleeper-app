import { describe, expect, it } from 'vitest';
import { changeText, factorRows, rankedScores, scoresByPlayerId, scoreTrackRecord } from './dynastyScores.js';

const player = (playerId, position, scoreRank, change, extra = {}) => ({
    playerId,
    position,
    scoreRank,
    change,
    basis: 'stats',
    ...extra,
});
const RESPONSE = {
    tested: { up: { kept: 0.95 }, same: { kept: 0.85 }, down: { kept: 0.72 } },
    players: [
        player('nacua', 'WR', 1, 0.27),
        player('allen', 'QB', 2, 0, { basis: 'price' }),
        player('henry', 'RB', 3, -0.3),
        player('golden', 'WR', 4, 0.33),
        player('chase', 'WR', 5, -0.07),
    ],
};
const ids = (scores) => scores.map((score) => score.playerId);

describe('rankedScores', () => {
    it('lists by score, or by how far above or below KTC', () => {
        expect(ids(rankedScores(RESPONSE))).toEqual(['nacua', 'allen', 'henry', 'golden', 'chase']);
        expect(ids(rankedScores(RESPONSE, { order: 'up' }))).toEqual(['golden', 'nacua']);
        expect(ids(rankedScores(RESPONSE, { order: 'down' }))).toEqual(['henry', 'chase']);
    });

    it('narrows to a position and to your roster', () => {
        expect(ids(rankedScores(RESPONSE, { position: 'WR' }))).toEqual(['nacua', 'golden', 'chase']);
        expect(ids(rankedScores(RESPONSE, { mine: new Set(['henry', 'chase']), position: 'WR' }))).toEqual(['chase']);
        expect(rankedScores(undefined)).toEqual([]);
    });
});

it('writes a change as a signed percent, and says when a score is KTC’s own', () => {
    expect(RESPONSE.players.map(changeText)).toEqual(['+27%', 'KTC', '−30%', '+33%', '−7%']);
    expect(changeText({ basis: 'stats', change: 0.002 })).toBe('±0%');
});

it('explains a score biggest reason first, and skips a factor it cannot name', () => {
    const factors = [
        { id: 'age', figure: 25.5, typical: 25.3, effect: -0.012 },
        { id: 'workload', figure: 24.3, typical: 16.9, effect: 0.31 },
        { id: 'snap_trend', figure: 0.03, typical: -0.004, effect: 0.02 },
        { id: 'moon_phase', figure: 1, typical: 1, effect: 0.5 },
    ];

    expect(factorRows({ factors })).toEqual([
        { id: 'workload', label: 'Workload a game', his: '24.3', typical: '16.9', effect: 31 },
        { id: 'snap_trend', label: 'Snap share, last 5', his: '+3 pts', typical: 'steady', effect: 2 },
        { id: 'age', label: 'Age', his: '25', typical: '25', effect: -1 },
    ]);
    expect(factorRows(undefined)).toEqual([]);
});

it('keys by id, and says how the score did before', () => {
    expect(scoresByPlayerId(RESPONSE).henry.change).toBe(-0.3);
    expect(scoresByPlayerId(undefined)).toEqual({});
    expect(scoreTrackRecord(RESPONSE)).toMatch(/kept 95%.*kept 72%/);
    expect(scoreTrackRecord({})).toBeNull();
});
