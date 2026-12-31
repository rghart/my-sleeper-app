// Reading the /matchups response: what a defense gives up to a position, and
// who a player faces next. Pure.

/** Defenses best-to-worst for a position, each as `{ team, ...rating }`. */
export function defensesFor(response, position) {
    return (response?.defenses || [])
        .map((defense) => ({ team: defense.team, ...defense.ratings[position] }))
        .sort((a, b) => a.rank - b.rank);
}

// A quarter of the league at each end. In between, a matchup is not worth a
// word: the ratings there are within a point of average.
const NOTABLE = 8;

/** `'good'`, `'tough'` or null for one in the middle. */
export function matchupTone(rank, teams = 32) {
    if (rank <= NOTABLE) return 'good';
    return rank > teams - NOTABLE ? 'tough' : null;
}

/**
 * A player's remaining games, soonest first, each with the defense's rating at
 * his position: `{ week, opponent, home, rating, tone }`. Empty on a team with
 * no games left, or for a position that is not rated.
 */
export function playerMatchups(response, player, limit = 3) {
    const games = response?.upcoming?.[player?.team] || [];
    const ratings = Object.fromEntries((response?.defenses || []).map((defense) => [defense.team, defense.ratings]));

    return games
        .slice(0, limit)
        .map((game) => ({ ...game, rating: ratings[game.opponent]?.[player.position] }))
        .filter((game) => game.rating)
        .map((game) => ({ ...game, tone: matchupTone(game.rating.rank, response.defenses.length) }));
}

/** "vs DAL" at home, "at DAL" away. */
export const opponentText = ({ home, opponent }) => `${home ? 'vs' : 'at'} ${opponent}`;

/** "+3.0", "−1.2" or "0.0", on a real minus sign so the columns line up. */
export function signedPoints(points) {
    if (Math.abs(points) < 0.05) return '0.0';
    return `${points > 0 ? '+' : '−'}${Math.abs(points).toFixed(1)}`;
}
