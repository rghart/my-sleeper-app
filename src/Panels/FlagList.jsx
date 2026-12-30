import ListRow from '../Components/ListRow';
import PlayerAvatar from '../Components/PlayerAvatar';
import PositionTag from '../Components/PositionTag';
import InjuryTag from '../Components/InjuryTag';
import Spinner from '../Components/Spinner';
import { useLeagueInsight } from '../useLeagueInsight.js';
import { fetchLeagueSignals } from '../lib/sleeperApi.js';
import { playerOwnership } from '../lib/rosterInfo.js';
import { flagGroups, trackRecord, windowText } from '../lib/usageSignals.js';

// Buy low and Sell high, inside Trades: who has scored well under or over what
// his workload was worth lately, grouped by whose he is.

const signed = (gap) => `${gap > 0 ? '+' : '−'}${Math.abs(gap).toFixed(1)}`;

const FlagRow = ({ signal, player, ownership, onOpen }) => {
    const { points, expected, gap } = signal.recent;
    // The group heading already says "yours" or "free agent"; only another
    // team's name is news.
    const owner = ownership.kind === 'other' ? ` · ${ownership.label}` : '';

    return (
        <ListRow
            onClick={() => onOpen(signal.playerId)}
            label={`${player.full_name}, ${ownership.label}, ${points} points a game, workload worth ${expected}`}
            leading={<PlayerAvatar playerId={signal.playerId} name={player.full_name} team={player.team} />}
            name={player.full_name}
            nameAfter={<InjuryTag player={player} />}
            meta={`${points.toFixed(1)} pts, worth ${expected.toFixed(1)}${owner}`}
            trailing={
                <>
                    <span className="text-ink w-[42px] text-right font-mono text-[13px] font-semibold tabular-nums">
                        {signed(gap)}
                    </span>
                    <PositionTag position={player.position} />
                </>
            }
        />
    );
};

const EXPLAIN = {
    buy: 'Getting the work without the points.',
    sell: 'Scoring more than their work is worth.',
};

const FlagList = ({ flag, leagueID, playerInfo, rosterInfo, myDisplayName, onOpenPlayer }) => {
    const { data: response, loading } = useLeagueInsight(fetchLeagueSignals, leagueID);

    if (loading) {
        return (
            <div className="flex min-h-40 items-center justify-center">
                <Spinner />
            </div>
        );
    }

    if (!response) {
        return (
            <p className="text-ink-muted m-0 px-4 py-2 text-sm leading-snug">
                Couldn&rsquo;t load player workloads. The player service may be unavailable.
            </p>
        );
    }

    const ownershipOf = (playerId) => playerOwnership({ rosterInfo, playerId, myDisplayName });
    const groups = flagGroups({ response, flag, ownershipOf });

    return (
        <div className="flex flex-col gap-4 pb-4">
            <div className="flex flex-col gap-1 px-4">
                <p className="text-ink m-0 text-sm font-semibold">{EXPLAIN[flag]}</p>
                {/* Points, not price: tested, the players flagged here did not
                    go on to gain or lose dynasty value the way the words "buy"
                    and "sell" suggest. */}
                <p className="text-ink-muted m-0 text-[13px] leading-snug">
                    {trackRecord(response, flag)} That is about points. Trade value may not follow.
                </p>
                <p className="text-ink-dim m-0 font-mono text-[11px]">{windowText(response)}</p>
            </div>
            {groups.length === 0 && (
                <p className="text-ink-muted m-0 px-4 text-sm">Nobody is far enough from their workload right now.</p>
            )}
            {groups.map((group) => (
                <section key={group.id}>
                    <h3 className="text-ink-dim m-0 px-4 pb-1 font-mono text-[10px] font-semibold tracking-[.1em] uppercase">
                        {group.title}
                    </h3>
                    <ul className="m-0 flex list-none flex-col gap-0.5 px-2">
                        {group.players
                            .filter((signal) => playerInfo?.[signal.playerId])
                            .map((signal) => (
                                <li key={signal.playerId}>
                                    <FlagRow
                                        signal={signal}
                                        player={playerInfo[signal.playerId]}
                                        ownership={ownershipOf(signal.playerId)}
                                        onOpen={onOpenPlayer}
                                    />
                                </li>
                            ))}
                    </ul>
                </section>
            ))}
        </div>
    );
};

export default FlagList;
