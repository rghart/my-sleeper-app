import { useState } from 'react';
import ListRow from '../Components/ListRow';
import PlayerAvatar from '../Components/PlayerAvatar';
import SegmentedControl from '../Components/SegmentedControl';
import Spinner from '../Components/Spinner';
import { formatValue } from '../Components/ValueChip';
import { useLeagueInsight } from '../useLeagueInsight.js';
import { usePlayerCard } from '../usePlayerCard.jsx';
import { fetchLeagueDynastyScores } from '../lib/sleeperApi.js';
import { playerOwnership } from '../lib/rosterInfo.js';
import { changeText, rankedScores, scoreTrackRecord } from '../lib/dynastyScores.js';

// The dynasty score: KTC's value, moved by the few things about a player that
// say where his price goes next. The list is the ranking; why one player moved
// is on his card.

const ORDERS = [
    { value: 'score', label: 'Best' },
    { value: 'up', label: 'Above KTC' },
    { value: 'down', label: 'Below KTC' },
];
const POSITIONS = [
    { value: null, label: 'All' },
    ...['QB', 'RB', 'WR', 'TE'].map((position) => ({ value: position, label: position })),
];

// Past this the list is players nobody trades for, and it is one tap away.
const FIRST = 60;

const EMPTY = {
    score: 'Nobody here has a dynasty value.',
    up: 'Nobody here scores above their KTC value.',
    down: 'Nobody here scores below their KTC value.',
};

const changeTone = ({ basis, change }) => {
    if (basis === 'price' || Math.abs(change) < 0.03) return 'text-ink-dim';
    return change > 0 ? 'text-live' : 'text-warn';
};

const ScoreRow = ({ score, player, ownership, onOpen }) => (
    <ListRow
        onClick={() => onOpen(score.playerId)}
        label={`${player.full_name}, ${ownership.label}, score ${score.score}, KTC ${score.value}`}
        ordinal={score.scoreRank}
        ordinalWidth="26px"
        ordinalClassName="text-right text-[12px] font-medium text-ink-muted"
        leading={<PlayerAvatar playerId={score.playerId} name={player.full_name} team={player.team} />}
        name={player.full_name}
        flag={ownership.kind === 'mine' ? { text: 'YOU', tone: 'mine' } : undefined}
        meta={[player.position, `KTC ${formatValue(score.value)}`, ownership.kind !== 'mine' && ownership.label]
            .filter(Boolean)
            .join(' · ')}
        trailing={
            <span className="flex w-[52px] flex-col items-end font-mono tabular-nums">
                <span className="text-ink text-[14px] leading-5 font-semibold">{formatValue(score.score)}</span>
                <span className={`text-[11px] leading-[14px] ${changeTone(score)}`}>{changeText(score)}</span>
            </span>
        }
    />
);

const ValuesPanel = ({ leagueID, playerInfo, rosterInfo, myDisplayName }) => {
    const [order, setOrder] = useState('score');
    const [position, setPosition] = useState(null);
    const [onlyMine, setOnlyMine] = useState(false);
    const [showAll, setShowAll] = useState(false);
    const { data: response, loading } = useLeagueInsight(fetchLeagueDynastyScores, leagueID);
    const { openPlayer, playerCard } = usePlayerCard({ leagueID, playerInfo, rosterInfo, myDisplayName });

    if (loading) {
        return (
            <div className="flex min-h-40 items-center justify-center">
                <Spinner />
            </div>
        );
    }

    if (!response) {
        return (
            <p className="text-ink-muted m-0 flex min-h-11 items-center px-4 text-sm">
                Couldn&rsquo;t load dynasty values. The value service may be unavailable.
            </p>
        );
    }

    const ownershipOf = (playerId) => playerOwnership({ rosterInfo, playerId, myDisplayName });
    const mine = onlyMine
        ? new Set([...rosterInfo.keys()].filter((playerId) => ownershipOf(playerId).kind === 'mine'))
        : null;
    const ranked = rankedScores(response, { order, position, mine }).filter((score) => playerInfo?.[score.playerId]);
    const shown = showAll ? ranked : ranked.slice(0, FIRST);

    return (
        <div className="flex flex-col gap-3 pb-6">
            <div className="flex flex-col items-start gap-3 px-4 pt-4">
                <h2 className="text-ink m-0 text-[20px] font-bold tracking-[-.02em]">Values</h2>
                <p className="text-ink-muted m-0 text-[13px] leading-snug">
                    KTC&rsquo;s value, moved up or down for age, workload and how a player is using it.{' '}
                    {scoreTrackRecord(response)}
                </p>
                <SegmentedControl label="Order" options={ORDERS} value={order} onChange={setOrder} />
                <div className="flex w-full flex-wrap items-center gap-2">
                    <SegmentedControl label="Position" options={POSITIONS} value={position} onChange={setPosition} />
                    <button
                        type="button"
                        aria-pressed={onlyMine}
                        onClick={() => setOnlyMine((on) => !on)}
                        className={`min-h-11 rounded-full border px-3 font-mono text-[11px] font-semibold tracking-[.06em] uppercase ${
                            onlyMine ? 'border-mine bg-mine-chip text-mine' : 'border-line-mid text-ink-muted'
                        }`}
                    >
                        Mine
                    </button>
                </div>
            </div>

            {ranked.length === 0 ? (
                <p className="text-ink-muted m-0 px-4 text-sm">{EMPTY[order]}</p>
            ) : (
                <ul className="m-0 flex list-none flex-col gap-0.5 px-2">
                    {shown.map((score) => (
                        <li key={score.playerId}>
                            <ScoreRow
                                score={score}
                                player={playerInfo[score.playerId]}
                                ownership={ownershipOf(score.playerId)}
                                onOpen={openPlayer}
                            />
                        </li>
                    ))}
                </ul>
            )}
            {shown.length < ranked.length && (
                <button
                    type="button"
                    onClick={() => setShowAll(true)}
                    className="border-line text-ink-muted mx-4 min-h-11 rounded-full border text-[13px] font-semibold"
                >
                    Show all {ranked.length}
                </button>
            )}
            {playerCard}
        </div>
    );
};

export default ValuesPanel;
