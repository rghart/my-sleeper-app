import PositionTag from './PositionTag';
import Sheet from './Sheet';
import SignalTag from './SignalTag';
import Spinner from './Spinner';
import WorkloadChart from './WorkloadChart';
import { formatValue } from './ValueChip';
import { useLeagueInsight } from '../useLeagueInsight.js';
import { fetchLeagueDynastyScores, fetchLeagueMatchups, fetchLeagueSignals } from '../lib/sleeperApi.js';
import { changeText, factorRows, scoresByPlayerId } from '../lib/dynastyScores.js';
import { opponentText, playerMatchups, signedPoints } from '../lib/matchups.js';
import { driverSentence, roleSentence, signalsByPlayerId, workloadSentence } from '../lib/usageSignals.js';

// Everything the app knows about how one player is doing, in a sheet over
// whichever list he was tapped in. The lists stay one line a player because
// the detail is here.

const Section = ({ title, aside, children }) => (
    <section className="flex flex-col gap-2.5">
        <h3 className="text-ink-dim m-0 flex items-center gap-2 font-mono text-[10px] font-semibold tracking-[.1em] uppercase">
            {title}
            {aside}
        </h3>
        {children}
    </section>
);

const Note = ({ children }) => <p className="text-ink-muted m-0 text-[13px] leading-snug">{children}</p>;

const Workload = ({ signal }) => {
    const lines = [driverSentence(signal), roleSentence(signal)].filter(Boolean);
    return (
        <Section title={`Last ${signal.recent.games} games`} aside={<SignalTag flag={signal.flag} />}>
            <p className="text-ink m-0 text-[15px] leading-snug font-semibold">{workloadSentence(signal)}</p>
            {lines.map((line) => (
                <Note key={line}>{line}</Note>
            ))}
            <WorkloadChart weeks={signal.weeks} />
        </Section>
    );
};

const EFFECT_TONE = (effect) => (effect > 0 ? 'text-live' : effect < 0 ? 'text-warn' : 'text-ink-dim');

// Why his score is not KTC's value: what he has, what players at his price
// have, and how far the difference moves him.
const Score = ({ score }) => {
    const rows = factorRows(score);
    return (
        <Section title="Dynasty value">
            <p className="text-ink m-0 flex items-baseline gap-2">
                <span className="text-[22px] font-bold tabular-nums">{score.score.toLocaleString()}</span>
                <span className="text-ink-muted text-[13px]">
                    {score.basis === 'price'
                        ? 'same as KTC'
                        : `${changeText(score)} on KTC’s ${score.value.toLocaleString()}`}
                </span>
            </p>
            {rows.length > 0 ? (
                <table className="w-full border-collapse text-[13px] tabular-nums">
                    <thead>
                        <tr className="text-ink-dim font-mono text-[10px]">
                            <th className="pb-1 text-left font-medium">
                                <span className="sr-only">Factor</span>
                            </th>
                            <th className="pb-1 text-right font-medium">Him</th>
                            <th className="pb-1 text-right font-medium">Typical</th>
                            <th className="pb-1 text-right font-medium">Effect</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => (
                            <tr key={row.id} className="border-line-mid border-t">
                                <th scope="row" className="text-ink-muted py-1.5 text-left font-normal">
                                    {row.label}
                                </th>
                                <td className="text-ink py-1.5 text-right">{row.his}</td>
                                <td className="text-ink-muted py-1.5 text-right">{row.typical}</td>
                                <td className={`py-1.5 text-right font-semibold ${EFFECT_TONE(row.effect)}`}>
                                    {changeText({ basis: 'stats', change: row.effect / 100 })}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            ) : (
                <Note>
                    {score.position === 'QB'
                        ? 'Only age past 32 moves a quarterback. Nothing else beat KTC’s price.'
                        : 'Too little to go on yet, so this is KTC’s value unchanged.'}
                </Note>
            )}
            {rows.length > 0 && <Note>Typical is for players at his position and price.</Note>}
        </Section>
    );
};

const NextGames = ({ games, position }) => (
    <Section title="Next games">
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {games.map((game) => (
                <li key={game.week} className="flex items-baseline justify-between gap-3 text-[13px]">
                    <span className="text-ink">
                        Week {game.week} {opponentText(game)}
                    </span>
                    <span className="text-ink-muted">
                        {game.tone === 'good' && 'Good matchup, '}
                        {game.tone === 'tough' && 'Tough matchup, '}
                        <span className="tabular-nums">{signedPoints(game.rating.adjusted)}</span> for {position}s
                    </span>
                </li>
            ))}
        </ul>
    </Section>
);

/**
 * `player` is his `playerInfo` entry and `ownership` is `playerOwnership`'s
 * answer for him.
 */
const PlayerCard = ({ player, leagueID, ownership, onClose }) => {
    const signals = useLeagueInsight(fetchLeagueSignals, leagueID);
    const matchups = useLeagueInsight(fetchLeagueMatchups, leagueID);
    const scores = useLeagueInsight(fetchLeagueDynastyScores, leagueID);
    const signal = signalsByPlayerId(signals.data)[player.player_id];
    const score = scoresByPlayerId(scores.data)[player.player_id];
    const games = playerMatchups(matchups.data, player);
    const value = score?.value ?? signal?.value;

    const subtitle = [player.team || 'No team', ownership.label, value && `KTC ${formatValue(value)}`]
        .filter(Boolean)
        .join(' · ');

    return (
        <Sheet
            title={player.full_name}
            subtitle={subtitle}
            onClose={onClose}
            centerOnDesktop
            headerAction={<PositionTag position={player.position} />}
        >
            <div className="flex flex-col gap-6 px-4 py-4">
                {signals.loading && (
                    <div className="flex min-h-40 items-center justify-center">
                        <Spinner />
                    </div>
                )}
                {!signals.loading && signal && <Workload signal={signal} />}
                {!signals.loading && !signal && (
                    <Note>
                        {signals.data
                            ? 'No games on file for him this season.'
                            : 'Couldn’t load his workload. The player service may be unavailable.'}
                    </Note>
                )}
                {score && <Score score={score} />}
                {games.length > 0 && <NextGames games={games} position={player.position} />}
            </div>
        </Sheet>
    );
};

export default PlayerCard;
