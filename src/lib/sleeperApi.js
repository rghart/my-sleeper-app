import { checkErrors } from './http.js';
import { decorateRosters } from './rosterInfo.js';
import { resolveLeagueSeason } from './sleeper.js';
import { teamsThatHavePlayed } from './gameLocks.js';
import APP_DB_URLS, { SLEEPER_API_URLS } from '../urls.js';
const {
    AVAILABILITY,
    DYNASTY_VALUES,
    FAAB,
    LEAGUE_DYNASTY_SCORES,
    LEAGUE_INTEL,
    LEAGUE_MATCHUPS,
    LEAGUE_RANKINGS,
    LEAGUE_SIGNALS,
    LEAGUE_WEAKNESSES,
    LEAGUE_TRADES,
    MANAGER_ACTIVITY,
    MARKET_VALUES,
    VALUE_STATUS,
} = APP_DB_URLS;
const { LEAGUE, USER_LEAGUES, USER_BY_NAME, NFL_STATE, DRAFT, SCHEDULE, ROSTERS, SLEEPER_USERS, TRADED_PICKS, DRAFTS } =
    SLEEPER_API_URLS;

// Every function here returns its data instead of writing it to state. That is
// the point of the module, not a stylistic preference: the two bugs in #96 and
// #98 were both "logic reads a value that has not settled yet", and both were
// only possible because a fetch wrote to state and something downstream read
// it straight back. A function that returns its result cannot be read early.
//
// Failures resolve to `undefined` rather than rejecting, matching fetchRequest
// in http.js. Callers must check before reading - that is the contract, and
// ignoring it is what caused #101 and #103.

// The player database lives in playerDatabase.js: it is cached between
// visits and retried on failure, which nothing else here needs.

/**
 * The season to request league data for. Falls back to the current calendar
 * year when the NFL state endpoint is unreachable, since every league URL
 * needs some season and a wrong one still renders.
 */
export async function fetchLeagueSeason() {
    return await fetch(NFL_STATE)
        .then(checkErrors)
        .then((response) => response.json())
        .then((nflState) => resolveLeagueSeason(nflState))
        .catch((error) => {
            console.error('Error fetching NFL state, falling back to current calendar year:', error);
            return String(new Date().getFullYear());
        });
}

/**
 * The NFL teams whose game this week has kicked off - the ones whose players
 * Sleeper has locked in place. Read fresh on every call, because the answer
 * changes by the hour on a Sunday.
 *
 * Resolves to `undefined` on failure, per this module's contract.
 */
export async function fetchTeamsThatHavePlayed() {
    try {
        const nflState = await fetch(NFL_STATE)
            .then(checkErrors)
            .then((response) => response.json());
        const games = await fetch(SCHEDULE(nflState.season))
            .then(checkErrors)
            .then((response) => response.json());
        return teamsThatHavePlayed({ games, nflState });
    } catch (error) {
        console.error('Error fetching the NFL schedule:', error);
        return undefined;
    }
}

/**
 * Resolves a typed Sleeper username to the account behind it.
 *
 * Three-way on purpose, because the caller has three different things to say.
 * A found account resolves to `{ userId, username }`; a username nobody owns
 * resolves to `null`; a failed request resolves to `undefined` per this
 * module's contract. "No such user" is not an error - it is the single most
 * likely outcome of typing a name by hand, and the connect form tells you to
 * check the spelling rather than offering a retry that would fail identically.
 *
 * Sleeper signals the not-found case with a 200 carrying a literal `null`
 * body, not a 404, so it arrives here as a successful request with nothing in
 * it. Checking the body is the only way to see it.
 */
export async function fetchSleeperUser(username) {
    const account = await fetch(USER_BY_NAME(username))
        .then(checkErrors)
        .then((response) => response.json())
        .catch((error) => {
            console.error('Error resolving Sleeper username:', error);
        });

    if (account === undefined) {
        return undefined;
    }
    if (!account || !account.user_id) {
        return null;
    }
    // The id is kept as the string Sleeper sends. It is numeric and long
    // enough to lose precision as a Number, and the whole app is keyed by it.
    return { userId: String(account.user_id), username: account.display_name || username };
}

/**
 * Every league the connected account is in for a season.
 *
 * Split out of the league bundle below, which used to fetch this alongside the
 * rest. It has to come first now: with no hardcoded league id left, this list
 * is what the app picks the starting league *from*, so it can no longer be one
 * of the parallel requests that assumes a league was already chosen.
 */
export async function fetchUserLeagues({ userId, season }) {
    return await fetch(USER_LEAGUES(userId, season))
        .then(checkErrors)
        .then((response) => response.json())
        .catch((error) => {
            console.error('Error fetching leagues for this Sleeper account:', error);
        });
}

/**
 * The five league requests that always travel together, resolved in parallel
 * and returned as one object with rosters already decorated. Resolves to
 * `undefined` if any of them fails - a partial league is not useful, and
 * silently rendering one is how a wrong board reaches the screen.
 */
export async function fetchLeagueBundle({ leagueID, season, userId }) {
    const LEAGUE_PATH = LEAGUE + leagueID + '/';
    const urls = [
        LEAGUE_PATH + ROSTERS,
        LEAGUE_PATH + SLEEPER_USERS,
        LEAGUE_PATH,
        USER_LEAGUES(userId, season),
        LEAGUE_PATH + DRAFTS,
    ];

    return await Promise.all(
        urls.map(async (url) => {
            const response = await fetch(url);
            return response.json();
        }),
    )
        .then(([rosterData, managerData, currentLeague, leagueIds, currentLeagueDrafts]) => ({
            rosterData: decorateRosters({ rosterData, managerData }),
            managerData,
            currentLeague,
            leagueIds,
            currentLeagueDrafts,
        }))
        .catch((error) => {
            console.error('Error:', error);
        });
}

/**
 * One league's rosters, undecorated - for finding your team in a league that
 * is not the one on screen, where the full five-request bundle would be four
 * requests too many.
 *
 * Resolves to `undefined` on failure, per this module's contract.
 */
export async function fetchLeagueRosters(leagueId) {
    return await fetch(LEAGUE + leagueId + '/' + ROSTERS)
        .then(checkErrors)
        .then((response) => response.json())
        .catch((error) => {
            console.error('Error fetching rosters:', error);
        });
}

/**
 * Picks that have changed hands. Returned rather than stored: threading this
 * value into the draft build as an argument is the fix from #98, where
 * round-tripping it through state meant the build read the previous value and
 * rendered every pick under its original roster.
 */
export async function fetchTradedDraftPicks(draftId) {
    return await fetch(DRAFT + draftId + '/' + TRADED_PICKS)
        .then((response) => response.json())
        .catch((error) => {
            console.error('Error:', error);
        });
}

/**
 * The draft's own settings. Resolves to `undefined` on failure, which callers
 * must substitute for - `DraftPanel` reads `currentDraft.draft_id`
 * unconditionally, so a missing object crashes the next render (#103).
 */
export async function fetchDraft(draftId) {
    return await fetch(DRAFT + draftId)
        .then((response) => response.json())
        .catch((error) => {
            console.error('Error:', error);
        });
}

/**
 * Who your leaguemates are and what they do in their other leagues
 * (docs/leaguemate-intel.md §3e) - how many leagues and drafts each is in,
 * their repeated targets, positional lean and reach-vs-ADP, plus a `corpus`
 * block saying how much was actually observed and when it was last crawled.
 *
 * `corpus` is not decoration: every tendency here is measured over a sample
 * that varies from 1 draft to 30, and a figure without its sample size is the
 * failure this feature keeps re-learning.
 *
 * Resolves to `undefined` on failure, per this module's contract.
 */
export async function fetchLeagueIntel({ leagueId, season }) {
    const params = new URLSearchParams(season ? { season } : {});

    return await fetch(`${LEAGUE_INTEL(leagueId)}?${params}`)
        .then(checkErrors)
        .then((response) => response.json())
        .catch((error) => {
            console.error('Error fetching league intel:', error);
        });
}

/**
 * One leaguemate's recent activity - trades, waiver claims and free-agent
 * adds across every league they are in, newest first.
 *
 * The response carries `coverage` alongside the transactions, and it is not
 * optional decoration: "5 trades" across 42 leagues and across 4 are
 * different claims. Render one only with the other to hand.
 *
 * Resolves to `undefined` on failure, per this module's contract.
 */
export async function fetchManagerActivity({ userId, season, limit, types }) {
    const params = new URLSearchParams();
    if (season) params.set('season', season);
    if (limit != null) params.set('limit', String(limit));
    if (types?.length) params.set('types', types.join(','));

    return await fetch(`${MANAGER_ACTIVITY(userId)}?${params}`)
        .then(checkErrors)
        .then((response) => response.json())
        .catch((error) => {
            console.error('Error fetching manager activity:', error);
        });
}

/**
 * Dynasty market values keyed by Sleeper id, each with how far it has moved
 * over `window` days, plus rookie pick values.
 *
 * `superflex` is not cosmetic. KeepTradeCut prices 1QB and superflex
 * separately and they are different games — in superflex the most valuable
 * asset is a quarterback — so a league's own shape decides which one is
 * true for it. Derived from the league rather than pinned, same rule
 * `leagueMarketSettings` already follows for FantasyCalc.
 *
 * Resolves to `undefined` on failure, per this module's contract. Values are
 * additive decoration: a rank list without them is exactly the list this app
 * rendered before, so callers drop the column rather than failing the screen.
 */
/**
 * What players actually went for in FAAB across the observed leagues.
 *
 * Resolves to `undefined` on failure, per this module's contract. Prices are
 * additive decoration in exactly the way values are: a row with no entry
 * renders as it did before this existed.
 *
 * `minClaims` is left alone on purpose. The response carries `claims` on
 * every entry and `lib/faab.js` decides what a given sample may say, so
 * filtering server-side would hand back a list the UI could not tell from a
 * complete one.
 */
export async function fetchFaabPrices() {
    return await fetch(FAAB)
        .then(checkErrors)
        .then((response) => response.json())
        .catch((error) => {
            console.error('Error fetching FAAB prices:', error);
        });
}

export async function fetchDynastyValues({ superflex = true, window } = {}) {
    const params = new URLSearchParams();
    // Sent only when false: the API defaults to superflex, and an absent
    // param and `true` mean the same thing to it.
    if (!superflex) params.set('superflex', 'false');
    if (window != null) params.set('window', String(window));

    const query = params.toString();

    return await fetch(query ? `${DYNASTY_VALUES}?${query}` : DYNASTY_VALUES)
        .then(checkErrors)
        .then((response) => response.json())
        .catch((error) => {
            console.error('Error fetching dynasty values:', error);
        });
}

/**
 * A league's power rankings from the backend (`GET /api/v1/leagues/:id/rankings`):
 * every team's Now and Future scores, tiers, best lineups and picks, plus
 * which sources it rests on, which were missing, and the tier thresholds.
 * Rosters are read live server-side, so this is as fresh as a Sleeper call.
 *
 * Resolves to `undefined` on failure, per this module's contract. That
 * includes the 503 the backend sends when it has no KTC values to rank with.
 */
export async function fetchLeagueRankings(leagueId) {
    return await fetch(LEAGUE_RANKINGS(leagueId))
        .then(checkErrors)
        .then((response) => response.json())
        .catch((error) => {
            console.error('Error fetching power rankings:', error);
        });
}

/**
 * Every rostered player's points against what his workload was worth, in the
 * league's scoring, with the ones far enough apart flagged `buy` or `sell`
 * (`GET /api/v1/leagues/:id/signals`). See lib/usageSignals.js for reading it.
 *
 * Resolves to `undefined` on failure, per this module's contract. That
 * includes a backend too old to have the endpoint.
 */
export async function fetchLeagueSignals(leagueId) {
    return await fetch(LEAGUE_SIGNALS(leagueId))
        .then(checkErrors)
        .then((response) => response.json())
        .catch((error) => {
            console.error('Error fetching usage signals:', error);
        });
}

/**
 * What every defense gives up to each position against an average one, and each
 * team's remaining games (`GET /api/v1/leagues/:id/matchups`). See
 * lib/matchups.js for reading it.
 *
 * Resolves to `undefined` on failure, per this module's contract.
 */
export async function fetchLeagueMatchups(leagueId) {
    return await fetch(LEAGUE_MATCHUPS(leagueId))
        .then(checkErrors)
        .then((response) => response.json())
        .catch((error) => {
            console.error('Error fetching matchups:', error);
        });
}

/**
 * Every player KTC prices, with that value moved by his age, workload,
 * efficiency and snap trend (`GET /api/v1/leagues/:id/dynasty-scores`). See
 * lib/dynastyScores.js for reading it.
 *
 * Resolves to `undefined` on failure, per this module's contract.
 */
export async function fetchLeagueDynastyScores(leagueId) {
    return await fetch(LEAGUE_DYNASTY_SCORES(leagueId))
        .then(checkErrors)
        .then((response) => response.json())
        .catch((error) => {
            console.error('Error fetching dynasty scores:', error);
        });
}

/**
 * Trades this manager and their leaguemates might both want.
 *
 * The response carries `rosterShape` alongside the suggestions, and it is not
 * decoration: a suggestion claims "you are deep here and thin there", and
 * rendering that without the counts behind it asks to be trusted rather than
 * showing its working. `leagueAverage` is the yardstick depth is measured
 * against - `starters` is for display only.
 *
 * Resolves to `undefined` on failure, per this module's contract.
 */
/**
 * A league's position-group strengths from the backend
 * (`GET /api/v1/leagues/:id/weaknesses`): per team, each group's z against
 * the league under the blend and under every source, plus its deficits and
 * surpluses. Shares the backend's league snapshot with the rankings, so
 * asking for both costs one set of Sleeper reads.
 *
 * Resolves to `undefined` on failure, per this module's contract.
 */
export async function fetchLeagueWeaknesses(leagueId) {
    return await fetch(LEAGUE_WEAKNESSES(leagueId))
        .then(checkErrors)
        .then((response) => response.json())
        .catch((error) => {
            console.error('Error fetching position strengths:', error);
        });
}

export async function fetchLeagueTrades({ leagueId, userId, superflex = true }) {
    const params = new URLSearchParams({ user_id: String(userId) });
    if (!superflex) params.set('superflex', 'false');

    return await fetch(`${LEAGUE_TRADES(leagueId)}?${params}`)
        .then(checkErrors)
        .then((response) => response.json())
        .catch((error) => {
            console.error('Error fetching trade suggestions:', error);
        });
}

/**
 * Leaguemate intel for a draft: who owns every remaining pick, and for each
 * player asked about, the odds they last to each of those picks
 * (docs/leaguemate-intel.md §3e).
 *
 * `playerIds` is the caller's own rank list. Sending it is what makes the
 * answer line up with the rows already on screen - without it the API picks
 * its own 20 targets by league ADP, which need not overlap the list at all.
 * A player the corpus has never seen is simply absent from `targets`; that is
 * the honest "no read", not an error, and the caller renders it as one.
 *
 * `atPick` is only for hypotheticals ("if I trade up to 30"). The response
 * carries the whole `byPick` matrix for every remaining pick, so moving the
 * pick selector between picks that are already on the board needs no refetch.
 *
 * Resolves to `undefined` on failure, per this module's contract. Intel is
 * additive - a rank list with no intel is exactly the list this app rendered
 * before the feature existed, so callers drop the extra column rather than
 * failing the whole sheet.
 */
export async function fetchAvailability({ draftId, userId, playerIds, atPick }) {
    const params = new URLSearchParams({ user_id: userId });
    // Left off entirely when empty rather than sent blank: an empty rank list
    // and "no opinion about which players" are different questions, and only
    // the second one wants the API to choose targets for itself.
    if (playerIds?.length) params.set('player_ids', playerIds.join(','));
    if (atPick != null) params.set('at_pick', String(atPick));

    return await fetch(`${AVAILABILITY(draftId)}?${params}`)
        .then(checkErrors)
        .then((response) => response.json())
        .catch((error) => {
            console.error('Error fetching leaguemate intel:', error);
        });
}

/**
 * The market's current values for a league shape, best player first.
 *
 * `settings` is that shape - see `leagueMarketSettings` in lib/marketValues.js.
 * Omitted entirely, the API answers with the slice it stores, which is a
 * superflex 12-team full-PPR dynasty league and quite possibly not yours.
 *
 * The response carries `settings` alongside the values, and it is not
 * optional decoration: these are superflex, 12-team, full-PPR numbers, and in
 * a 1-QB or 10-team league they are about a different game rather than
 * slightly off. Render one only with the other to hand - same rule as
 * `coverage` on manager activity.
 *
 * Resolves to `undefined` on failure, per this module's contract.
 */
export async function fetchMarketValues(settings) {
    // Only what the caller could work out, because the API falls back field
    // by field - a league whose scoring settings did not load should still get
    // its own size and format rather than nothing.
    const params = new URLSearchParams();
    if (settings?.dynasty != null) params.set('dynasty', String(settings.dynasty));
    if (settings?.numQbs != null) params.set('num_qbs', String(settings.numQbs));
    if (settings?.numTeams != null) params.set('num_teams', String(settings.numTeams));
    if (settings?.ppr != null) params.set('ppr', String(settings.ppr));

    const query = params.toString();

    return await fetch(query ? `${MARKET_VALUES}?${query}` : MARKET_VALUES)
        .then(checkErrors)
        .then((response) => response.json())
        .catch((error) => {
            console.error('Error fetching market values:', error);
        });
}

/**
 * Whether each market-value source is current, and whether KTC listed picks
 * the backend could not read. Drives the app-wide warning banner.
 *
 * Resolves to `undefined` on failure, per this module's contract - and the
 * banner then stays quiet rather than warning about a check it could not make.
 */
export async function fetchValueStatus() {
    return await fetch(VALUE_STATUS)
        .then(checkErrors)
        .then((response) => response.json())
        .catch((error) => {
            console.error('Error fetching value status:', error);
        });
}
