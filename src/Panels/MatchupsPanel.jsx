import { useState } from 'react';
import ListRow from '../Components/ListRow';
import PlayerAvatar from '../Components/PlayerAvatar';
import SegmentedControl from '../Components/SegmentedControl';
import Spinner from '../Components/Spinner';
import { useLeagueInsight } from '../useLeagueInsight.js';
import { usePlayerCard } from '../usePlayerCard.jsx';
import { fetchLeagueMatchups } from '../lib/sleeperApi.js';
import { playerOwnership } from '../lib/rosterInfo.js';
import { defensesFor, matchupTone, opponentText, playerMatchups, signedPoints } from '../lib/matchups.js';

// Which defenses give up the most to a position, with your own players' next
// games on top because that is the question behind it.

const POSITIONS = ['QB', 'RB', 'WR', 'TE'].map((position) => ({ value: position, label: position }));
const GROUP_NAMES = { QB: 'quarterbacks', RB: 'running backs', WR: 'receivers', TE: 'tight ends' };

const TONE = { good: 'text-live', tough: 'text-warn' };
const toneClass = (tone) => TONE[tone] ?? 'text-ink-muted';

const Heading = ({ children }) => (
    <h3 className="text-ink-dim m-0 px-4 pb-1 font-mono text-[10px] font-semibold tracking-[.1em] uppercase">
        {children}
    </h3>
);

const Rating = ({ rating, tone }) => (
    <span className={`w-[46px] text-right font-mono text-[14px] font-semibold tabular-nums ${toneClass(tone)}`}>
        {signedPoints(rating.adjusted)}
    </span>
);

const TeamLogo = ({ team }) => (
    <img
        src={`https://sleepercdn.com/images/team_logos/nfl/${team.toLowerCase()}.png`}
        alt=""
        loading="lazy"
        className="h-8 w-8 shrink-0 object-contain"
    />
);

const DefenseRow = ({ defense }) => (
    <ListRow
        as="div"
        label={`${defense.team}, ${defense.rank} of 32, ${signedPoints(defense.adjusted)} points against usual`}
        ordinal={defense.rank}
        ordinalWidth="22px"
        ordinalClassName="text-right text-[12px] font-medium text-ink-muted"
        leading={<TeamLogo team={defense.team} />}
        name={defense.team}
        meta={`allows ${defense.allowed.toFixed(1)} a game`}
        trailing={<Rating rating={defense} tone={matchupTone(defense.rank)} />}
    />
);

const MatchupsPanel = ({ leagueID, playerInfo, rosterInfo, myDisplayName }) => {
    const [position, setPosition] = useState('RB');
    const { data: response, loading } = useLeagueInsight(fetchLeagueMatchups, leagueID);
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
                Couldn&rsquo;t load matchups. The player service may be unavailable.
            </p>
        );
    }

    const mine = [...rosterInfo.keys()]
        .filter((playerId) => playerOwnership({ rosterInfo, playerId, myDisplayName }).kind === 'mine')
        .map((playerId) => playerInfo?.[playerId])
        .filter((player) => player?.position === position)
        .map((player) => ({ player, next: playerMatchups(response, player, 1)[0] }))
        .filter(({ next }) => next)
        .sort((a, b) => a.next.rating.rank - b.next.rating.rank);

    return (
        <div className="flex flex-col gap-4 pb-6">
            <div className="flex flex-col items-start gap-3 px-4 pt-4">
                <h2 className="text-ink m-0 text-[20px] font-bold tracking-[-.02em]">Matchups</h2>
                <SegmentedControl label="Position" options={POSITIONS} value={position} onChange={setPosition} />
                <p className="text-ink-muted m-0 text-[13px] leading-snug">
                    Points a team&rsquo;s {GROUP_NAMES[position]} score together against each defense, compared with
                    what they usually get. These are small edges, so use them to settle close calls.
                </p>
            </div>

            {mine.length > 0 && (
                <section>
                    <Heading>Your next games</Heading>
                    <ul className="m-0 flex list-none flex-col gap-0.5 px-2">
                        {mine.map(({ player, next }) => (
                            <li key={player.player_id}>
                                <ListRow
                                    onClick={() => openPlayer(player.player_id)}
                                    label={`${player.full_name}, week ${next.week} ${opponentText(next)}, ${signedPoints(next.rating.adjusted)} points against usual`}
                                    leading={
                                        <PlayerAvatar
                                            playerId={player.player_id}
                                            name={player.full_name}
                                            team={player.team}
                                        />
                                    }
                                    name={player.full_name}
                                    meta={`Week ${next.week} ${opponentText(next)}`}
                                    trailing={<Rating rating={next.rating} tone={next.tone} />}
                                />
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            <section>
                <Heading>Every defense, softest first</Heading>
                <ul className="m-0 flex list-none flex-col gap-0.5 px-2">
                    {defensesFor(response, position).map((defense) => (
                        <li key={defense.team}>
                            <DefenseRow defense={defense} />
                        </li>
                    ))}
                </ul>
                <p className="text-ink-dim m-0 px-4 pt-2 font-mono text-[11px]">
                    Through week {response.week}, adjusted for the offenses each one faced
                </p>
            </section>
            {playerCard}
        </div>
    );
};

export default MatchupsPanel;
