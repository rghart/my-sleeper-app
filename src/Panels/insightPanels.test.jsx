import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MatchupsPanel from './MatchupsPanel';
import MoversPanel from './MoversPanel';
import SlotRow from './SlotRow';
import TradesPanel from './TradesPanel';
import ValuesPanel from './ValuesPanel';
import { clearInsightCache } from '../useLeagueInsight.js';

// The screens built on the backend's usage data: Trades' flags, Matchups,
// Values, and the player card all three open. Driven through a URL-routed
// fetch, so the wiring is under test and not only the markup.

const PLAYERS = {
    hall: { player_id: 'hall', full_name: 'Breece Hall', position: 'RB', team: 'NYJ' },
    gibbs: { player_id: 'gibbs', full_name: 'Jahmyr Gibbs', position: 'RB', team: 'DET' },
    allen: { player_id: 'allen', full_name: 'Josh Allen', position: 'QB', team: 'BUF' },
};
const ROSTERS = new Map([
    ['hall', { is_taken: true, rostered_by: 'rival' }],
    ['gibbs', { is_taken: true, rostered_by: 'me' }],
]);

const signal = (playerId, flag, points, expected) => ({
    playerId,
    position: 'RB',
    flag,
    driver: flag && 'touchdowns',
    role: 'steady',
    value: 5000,
    recent: {
        games: 4,
        points,
        expected,
        gap: points - expected,
        touchdowns: 0,
        expectedTouchdowns: 2.8,
        snapShare: 0.5,
    },
    season: { snapShare: 0.5 },
    weeks: [
        { week: 15, opponent: 'ARI', points: 5.9, expected: 13.1 },
        { week: 16, opponent: 'NE', points: 8, expected: 13.9 },
    ],
});
const rating = (rank, adjusted) => ({ rank, adjusted, allowed: 25, average: 22 });
const everyPosition = (value) => ({ QB: value, RB: value, WR: value, TE: value });

const RESPONSES = {
    signals: {
        week: 16,
        rules: { window: 4 },
        tested: { buy: { rate: 0.61 }, sell: { rate: 0.82 } },
        players: [signal('hall', 'buy', 6.2, 14), signal('gibbs', 'sell', 31.5, 22.1)],
    },
    matchups: {
        week: 16,
        defenses: [
            { team: 'DAL', ratings: everyPosition(rating(1, 3)) },
            { team: 'KC', ratings: everyPosition(rating(2, -1.8)) },
        ],
        upcoming: { DET: [{ week: 17, opponent: 'DAL', home: true }] },
    },
    'dynasty-scores': {
        tested: { up: { kept: 0.95 }, same: { kept: 0.85 }, down: { kept: 0.72 } },
        players: [
            {
                playerId: 'gibbs',
                position: 'RB',
                value: 9996,
                score: 10532,
                change: 0.054,
                scoreRank: 1,
                basis: 'stats',
                factors: [{ id: 'workload', figure: 23.9, typical: 21, effect: 0.05 }],
            },
            {
                playerId: 'allen',
                position: 'QB',
                value: 9996,
                score: 9996,
                change: 0,
                scoreRank: 2,
                basis: 'price',
                factors: [],
            },
            {
                playerId: 'hall',
                position: 'RB',
                value: 5000,
                score: 4500,
                change: -0.1,
                scoreRank: 3,
                basis: 'stats',
                factors: [{ id: 'age', figure: 25.5, typical: 25, effect: -0.1 }],
            },
        ],
    },
    trades: {
        rosterShape: null,
        suggestions: [
            {
                partnerId: 'r',
                partnerName: 'rival',
                give: ['gibbs'],
                get: ['hall'],
                giveValue: 1,
                getValue: 1,
                rawGap: 0,
            },
        ],
    },
    'dynasty-values': { values: [{ playerId: 'hall', value: 5000, change: 500, changePct: 11 }] },
};

let down;

beforeEach(() => {
    clearInsightCache();
    down = new Set();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    globalThis.fetch = vi.fn((url) => {
        const name = String(url).split('?')[0].split('/').pop();
        const body = down.has(name) ? undefined : RESPONSES[name];
        return Promise.resolve({ ok: Boolean(body), status: body ? 200 : 503, json: () => Promise.resolve(body) });
    });
});

afterEach(() => vi.restoreAllMocks());

const league = { leagueID: 'L1', playerInfo: PLAYERS, rosterInfo: ROSTERS, myDisplayName: 'me' };
const show = async (name) => await userEvent.click(await screen.findByRole('button', { name }));

describe('Trades', () => {
    beforeEach(() => render(<TradesPanel {...league} sleeperUserId="u" />));

    it('tags flagged players in the ideas', async () => {
        const hall = await screen.findByRole('button', { name: /Breece Hall/ });
        expect(await within(hall).findByText('BUY')).toBeVisible();
        expect(within(screen.getByRole('button', { name: /Jahmyr Gibbs/ })).getByText('SELL')).toBeVisible();
    });

    it('lists buys by whose they are, with how often the flag has been right', async () => {
        await show('Buy low');

        expect(await screen.findByRole('heading', { name: 'On other teams' })).toBeVisible();
        expect(screen.getByText('6.2 pts, worth 14.0 · rival')).toBeVisible();
        expect(screen.getByText('−7.8')).toBeVisible();
        expect(screen.getByText(/61% of these scored more.*Trade value may not follow/)).toBeVisible();
        expect(screen.queryByText('Jahmyr Gibbs')).toBeNull();
    });

    it('opens a card with the workload, the value and the next games', async () => {
        await show('Sell high');
        await show(/Jahmyr Gibbs/);
        const card = await screen.findByRole('dialog', { name: 'Jahmyr Gibbs' });

        expect(await within(card).findByText('31.5 points a game on a workload worth 22.1.')).toBeVisible();
        expect(await within(card).findByText('+5% on KTC’s 9,996')).toBeVisible();
        expect(within(card).getByRole('row', { name: /Workload a game 23.9 21.0 \+5%/ })).toBeVisible();
        expect(within(card).getByText('Week 17 vs DAL')).toBeVisible();
        expect(within(card).getByText('DET · Yours · KTC 10.0k')).toBeVisible();
    });

    it('reads out the week you tap in the chart', async () => {
        await show('Buy low');
        await show(/Breece Hall/);
        const card = await screen.findByRole('dialog', { name: 'Breece Hall' });

        expect(await within(card).findByText(/Week 16 vs NE: 8.0 points/)).toBeVisible();
        await userEvent.click(within(card).getByRole('button', { name: /^Week 15/ }));
        expect(within(card).getByText(/Week 15 vs ARI: 5.9 points, workload worth 13.1/)).toBeVisible();
    });
});

describe('without the new endpoints', () => {
    beforeEach(() => ['signals', 'matchups', 'dynasty-scores'].forEach((name) => down.add(name)));

    it('Trades still shows its ideas, and each new screen says it could not load', async () => {
        const { unmount } = render(<TradesPanel {...league} sleeperUserId="u" />);
        expect(await screen.findByText('Breece Hall')).toBeVisible();
        expect(screen.queryByText('BUY')).toBeNull();
        await show('Buy low');
        expect(await screen.findByText(/Couldn’t load player workloads/)).toBeVisible();
        unmount();

        render(<MatchupsPanel {...league} />);
        expect(await screen.findByText(/Couldn’t load matchups/)).toBeVisible();
        render(<ValuesPanel {...league} />);
        expect(await screen.findByText(/Couldn’t load dynasty values/)).toBeVisible();
    });
});

it('Movers tags its rows and opens the card', async () => {
    render(<MoversPanel {...league} />);
    const row = await screen.findByRole('button', { name: /Breece Hall, rival, up 11 percent/ });
    expect(await within(row).findByText('BUY')).toBeVisible();
    await userEvent.click(row);
    expect(await screen.findByRole('dialog', { name: 'Breece Hall' })).toBeVisible();
});

describe('Matchups', () => {
    it('puts your own next games above the 32 defenses', async () => {
        render(<MatchupsPanel {...league} />);

        expect(await screen.findByRole('button', { name: /Jahmyr Gibbs, week 17 vs DAL, \+3.0/ })).toBeVisible();
        expect(screen.queryByText('Breece Hall')).toBeNull();
        expect(screen.getAllByRole('group', { name: /points against usual/ })).toHaveLength(2);

        // Nobody of yours at the position: the section goes, the list stays.
        await show('QB');
        expect(screen.queryByRole('heading', { name: 'Your next games' })).toBeNull();
        expect(screen.getByText(/Points a team’s quarterbacks/)).toBeVisible();
    });
});

describe('Values', () => {
    const names = () =>
        screen.getAllByRole('button', { name: /, score / }).map((row) => row.getAttribute('aria-label').split(',')[0]);

    it('ranks by score, and narrows by direction, position and your roster', async () => {
        render(<ValuesPanel {...league} />);
        await screen.findByText('Josh Allen');
        expect(names()).toEqual(['Jahmyr Gibbs', 'Josh Allen', 'Breece Hall']);

        await show('Below KTC');
        expect(names()).toEqual(['Breece Hall']);
        await show('Best');
        await show('RB');
        expect(names()).toEqual(['Jahmyr Gibbs', 'Breece Hall']);
        await show('Mine');
        expect(names()).toEqual(['Jahmyr Gibbs']);
    });

    it('says a quarterback’s score is KTC’s own', async () => {
        render(<ValuesPanel {...league} />);
        await show(/Josh Allen/);
        expect(await screen.findByText(/Only age past 32 moves a quarterback/)).toBeVisible();
    });
});

it('a lineup slot says who he plays, and whether that matters', () => {
    const slot = { label: 'RB', playerId: 'gibbs' };
    render(<SlotRow slot={slot} index={0} playerInfo={PLAYERS} matchups={RESPONSES.matchups} onOpen={() => {}} />);
    expect(screen.getByText('DET · vs DAL, good matchup')).toBeVisible();
});
