import { describe, expect, it } from 'vitest';
import {
    driverSentence,
    flagGroups,
    roleSentence,
    signalsByPlayerId,
    trackRecord,
    windowText,
    workloadSentence,
} from './usageSignals.js';

// Breece Hall as /signals had him on 2026-12-30.
const HALL = {
    playerId: '8155',
    position: 'RB',
    flag: 'buy',
    driver: 'touchdowns',
    role: 'shrinking',
    recent: { games: 4, points: 6.2, expected: 14, gap: -7.8, touchdowns: 0, expectedTouchdowns: 2.8, snapShare: 0.5 },
    season: { snapShare: 0.62 },
};
const flagged = (playerId, flag, gap) => ({ playerId, flag, recent: { gap } });

const RESPONSE = {
    week: 16,
    rules: { window: 4 },
    tested: { buy: { rate: 0.61 }, sell: { rate: 0.82 } },
    players: [
        flagged('mild', 'buy', -3.1),
        flagged('mine', 'buy', -9),
        flagged('cold', 'buy', -6),
        flagged('free', 'buy', -4),
        flagged('hot', 'sell', 5),
        { playerId: 'level', flag: null, recent: { gap: 0.2 } },
    ],
};
const OWNERS = { mine: 'mine', free: 'free' };
const ownershipOf = (playerId) => ({ kind: OWNERS[playerId] ?? 'other' });
const ids = (groups) => groups.map((group) => [group.id, group.players.map((player) => player.playerId)]);

describe('flagGroups', () => {
    it('puts other teams’ buys first, widest gap first, and yours last as holds', () => {
        expect(ids(flagGroups({ response: RESPONSE, flag: 'buy', ownershipOf }))).toEqual([
            ['other', ['cold', 'mild']],
            ['free', ['free']],
            ['mine', ['mine']],
        ]);
    });

    it('drops empty groups, and answers nothing for a response that did not load', () => {
        expect(ids(flagGroups({ response: RESPONSE, flag: 'sell', ownershipOf }))).toEqual([['other', ['hot']]]);
        expect(flagGroups({ response: undefined, flag: 'sell', ownershipOf })).toEqual([]);
    });
});

describe('the words', () => {
    it('says what he scored, what the work was worth, and why they differ', () => {
        expect(workloadSentence(HALL)).toBe('6.2 points a game on a workload worth 14.0.');
        expect(driverSentence(HALL)).toBe('Mostly touchdowns: 0 on chances worth 2.8.');
        expect(driverSentence({ ...HALL, flag: null })).toBeNull();
        expect(driverSentence({ ...HALL, flag: 'sell', driver: 'yards_and_catches' })).toMatch(/beyond/);
    });

    it('says which way the role is going, and nothing without snap counts', () => {
        expect(roleSentence(HALL)).toBe('Shrinking role: 50% of snaps lately, 62% on the season.');
        expect(roleSentence({ ...HALL, role: 'steady' })).toBe('On the field for 50% of snaps lately.');
        expect(roleSentence({ ...HALL, recent: { ...HALL.recent, snapShare: null } })).toBeNull();
    });

    it('says how often the flag was right, when the server knows', () => {
        expect(trackRecord(RESPONSE, 'buy')).toMatch(/61% of these scored more/);
        expect(trackRecord(RESPONSE, 'sell')).toMatch(/82% of these scored less/);
        expect(trackRecord({ tested: null }, 'buy')).toBeNull();
        expect(windowText(RESPONSE)).toBe('Last 4 games, through week 16');
    });
});

it('keys signals by player id, and is empty for a failed load', () => {
    expect(signalsByPlayerId(RESPONSE).hot.flag).toBe('sell');
    expect(signalsByPlayerId(undefined)).toEqual({});
});
