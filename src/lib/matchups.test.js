import { describe, expect, it } from 'vitest';
import { defensesFor, matchupTone, opponentText, playerMatchups, signedPoints } from './matchups.js';

const rating = (rank, adjusted) => ({ rank, adjusted, allowed: 20, average: 20 });
const RESPONSE = {
    defenses: [
        { team: 'PHI', ratings: { RB: rating(2, -1), WR: rating(1, 2.2) } },
        { team: 'DAL', ratings: { RB: rating(1, 3), WR: rating(2, 1.6) } },
    ],
    upcoming: {
        NYJ: [
            { week: 17, opponent: 'DAL', home: false },
            { week: 18, opponent: 'PHI', home: true },
        ],
    },
};

it('lists defenses softest first for the position asked about', () => {
    expect(defensesFor(RESPONSE, 'RB').map((defense) => defense.team)).toEqual(['DAL', 'PHI']);
    expect(defensesFor(RESPONSE, 'WR').map((defense) => defense.team)).toEqual(['PHI', 'DAL']);
    expect(defensesFor(undefined, 'RB')).toEqual([]);
});

it('calls only the top and bottom quarter good or tough', () => {
    expect([1, 8, 9, 24, 25, 32].map((rank) => matchupTone(rank))).toEqual([
        'good',
        'good',
        null,
        null,
        'tough',
        'tough',
    ]);
});

describe('playerMatchups', () => {
    it('rates each remaining game at his position', () => {
        const games = playerMatchups(RESPONSE, { team: 'NYJ', position: 'RB' });
        expect(games.map((game) => [game.week, game.opponent, game.rating.adjusted])).toEqual([
            [17, 'DAL', 3],
            [18, 'PHI', -1],
        ]);
        expect(playerMatchups(RESPONSE, { team: 'NYJ', position: 'RB' }, 1)).toHaveLength(1);
    });

    it('is empty with no games left, no team, an unrated position or no response', () => {
        expect(playerMatchups(RESPONSE, { team: 'SEA', position: 'RB' })).toEqual([]);
        expect(playerMatchups(RESPONSE, { team: null, position: 'RB' })).toEqual([]);
        expect(playerMatchups(RESPONSE, { team: 'NYJ', position: 'K' })).toEqual([]);
        expect(playerMatchups(undefined, { team: 'NYJ', position: 'RB' })).toEqual([]);
    });
});

it('writes opponents and signed points', () => {
    expect(opponentText({ home: true, opponent: 'DAL' })).toBe('vs DAL');
    expect(opponentText({ home: false, opponent: 'DAL' })).toBe('at DAL');
    expect([3, -1.24, 0.04, -0.04].map(signedPoints)).toEqual(['+3.0', '−1.2', '0.0', '0.0']);
});
