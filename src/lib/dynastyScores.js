// Reading the /dynasty-scores response: KTC's values moved by the stats that
// predict their next year. Pure.

/** The response's players keyed by Sleeper id. Empty when it did not load. */
export function scoresByPlayerId(response) {
    return Object.fromEntries((response?.players || []).map((player) => [String(player.playerId), player]));
}

const ORDERS = {
    score: (a, b) => a.scoreRank - b.scoreRank,
    up: (a, b) => b.change - a.change,
    down: (a, b) => a.change - b.change,
};

/**
 * The list for one screen: `order` is `score`, `up` (most above KTC) or `down`
 * (most below it). The last two leave out players the score did not move that
 * way. `position` and `mine` narrow it; `mine` is a set of player ids.
 */
export function rankedScores(response, { order = 'score', position = null, mine = null } = {}) {
    return (response?.players || [])
        .filter((player) => !position || player.position === position)
        .filter((player) => !mine || mine.has(String(player.playerId)))
        .filter((player) => order === 'score' || (order === 'up' ? player.change > 0 : player.change < 0))
        .sort(ORDERS[order]);
}

/** "+27%", "−7%", or "KTC" for a score that is KTC's value unchanged. */
export function changeText({ basis, change }) {
    const percent = Math.round(change * 100);
    if (basis === 'price') return 'KTC';
    if (percent === 0) return '±0%';
    return `${percent > 0 ? '+' : '−'}${Math.abs(percent)}%`;
}

const points = (value) => value.toFixed(1);
const snaps = (value) => {
    const share = Math.round(value * 100);
    return share === 0 ? 'steady' : `${share > 0 ? '+' : '−'}${Math.abs(share)} pts`;
};

// What each factor is called, and how its figures read.
const FACTORS = {
    // The server adds half a year to Sleeper's whole-year age to compare it.
    age: { label: 'Age', format: (value) => String(Math.floor(value)) },
    workload: { label: 'Workload a game', format: points },
    efficiency: { label: 'Points past workload', format: points },
    snap_trend: { label: 'Snap share, last 5', format: snaps },
};

/**
 * Why a score differs from KTC, biggest reason first: rows of
 * `{ id, label, his, typical, effect }`, all text but `effect`, which is a
 * whole percent. A factor this app does not know is left out rather than shown
 * under its id.
 */
export function factorRows(player) {
    return (player?.factors || [])
        .filter((factor) => FACTORS[factor.id])
        .map((factor) => ({
            id: factor.id,
            label: FACTORS[factor.id].label,
            his: FACTORS[factor.id].format(factor.figure),
            typical: FACTORS[factor.id].format(factor.typical),
            effect: Math.round(factor.effect * 100),
        }))
        .sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect));
}

const percent = (share) => `${Math.round(share * 100)}%`;

/** What happened to players rated this way in past seasons, or null. */
export function scoreTrackRecord(response) {
    const tested = response?.tested;
    if (!tested) return null;
    return `In past seasons, players it rated well above their price kept ${percent(tested.up.kept)} of their value a year later. Those rated well below kept ${percent(tested.down.kept)}.`;
}
