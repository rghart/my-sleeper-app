// Reading the /signals response: who is scoring under or over what his
// workload is worth. The backend decides who is flagged; this decides how it
// is said and grouped. Pure.

/** The response's players keyed by Sleeper id. Empty when it did not load. */
export function signalsByPlayerId(response) {
    return Object.fromEntries((response?.players || []).map((player) => [String(player.playerId), player]));
}

/**
 * Flagged players in the groups that say what to do about them, furthest from
 * their workload first. `ownershipOf(playerId)` is `playerOwnership` below.
 *
 * Whose he is changes the advice, not just the label: a buy on your own team
 * is a reason to hold, and a sell on somebody else's is a reason not to pay up.
 */
export function flagGroups({ response, flag, ownershipOf }) {
    const flagged = (response?.players || [])
        .filter((player) => player.flag === flag)
        .sort((a, b) => Math.abs(b.recent.gap) - Math.abs(a.recent.gap));
    const where = (kind) => flagged.filter((player) => ownershipOf(player.playerId).kind === kind);

    const groups =
        flag === 'buy'
            ? [
                  { id: 'other', title: 'On other teams', players: where('other') },
                  { id: 'free', title: 'Free agents', players: where('free') },
                  { id: 'mine', title: 'Yours, so hold', players: where('mine') },
              ]
            : [
                  { id: 'mine', title: 'Yours to shop', players: where('mine') },
                  { id: 'other', title: 'On other teams, so don’t overpay', players: where('other') },
                  { id: 'free', title: 'Free agents', players: where('free') },
              ];

    return groups.filter((group) => group.players.length > 0);
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "6.2 points a game on a workload worth 14.0." */
export function workloadSentence({ recent }) {
    return `${recent.points.toFixed(1)} points a game on a workload worth ${recent.expected.toFixed(1)}.`;
}

/**
 * What the gap is made of, or null for a player who is not flagged. Named
 * because touchdowns are the part you can check for yourself.
 */
export function driverSentence({ flag, driver, recent }) {
    if (!flag) return null;
    if (driver === 'touchdowns') {
        return `Mostly touchdowns: ${recent.touchdowns} on chances worth ${recent.expectedTouchdowns.toFixed(1)}.`;
    }
    return flag === 'buy'
        ? 'Mostly yards and catches he should have had.'
        : 'Mostly yards and catches beyond what his chances were worth.';
}

const percent = (share) => `${Math.round(share * 100)}%`;

/** How much he plays, or null without snap counts. */
export function roleSentence({ role, recent, season }) {
    if (recent.snapShare == null || season.snapShare == null) return null;
    const now = `${percent(recent.snapShare)} of snaps lately`;
    if (role === 'growing') return `Growing role: ${now}, ${percent(season.snapShare)} on the season.`;
    if (role === 'shrinking') return `Shrinking role: ${now}, ${percent(season.snapShare)} on the season.`;
    return `On the field for ${now}.`;
}

/** "Last 4 games, through week 16". */
export function windowText(response) {
    return `Last ${plural(response.rules.window, 'game')}, through week ${response.week}`;
}

/**
 * How often the flag was right in past seasons, which is the difference
 * between a hint and a promise. Null when the server did not say.
 */
export function trackRecord(response, flag) {
    const result = response?.tested?.[flag];
    if (!result) return null;
    const next = flag === 'buy' ? 'scored more' : 'scored less';
    return `In past seasons ${percent(result.rate)} of these ${next} over their next four games.`;
}
