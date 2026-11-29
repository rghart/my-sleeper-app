import { useMemo, useState } from 'react';
import ListRow from './ListRow';
import InjuryTag from './InjuryTag';
import { injuryAccessibleText, injuryDetail } from './injuryLabels.js';
import PositionTag from './PositionTag';
import OwnershipFilters, { DEFAULT_OWNERSHIP, matchesOwnership } from './OwnershipFilters';
import IntelDetail from './IntelDetail';
import IntelKey from './IntelTermTip';
import IntelPickSelector from './IntelPickSelector';
import { survivalBand, survivalTone } from './intelGlossary.js';
import { playerAccessibleName } from './playerInfoLabels.js';
import { slotAdmits } from '../lib/roster.js';
import { isInLineup, isTaken, rosteredBy } from '../lib/rosterInfo.js';
import { defaultAnalyzedPick, survivalAt } from '../lib/availability.js';

export const playerId = (entry) => entry.match_results[0][0];

// Eligibility expressed from the slot's side, not the player's: for each slot
// label in `slots`, ask which real positions it admits
// (eligiblePositionsForSlot), then check whether the player's own positions
// include any of them. A `TE` slot's admitted-positions list is `['TE']`
// alone, so this can never let a non-TE through it - the old direction
// (asking the player which slots it could ever fill, including every flex
// slot its position implies, then checking whether that list intersects
// `slots`) happened to agree in every case this app exercises, but expressed
// the relationship backwards.
//
// `fantasy_positions` is defaulted rather than dereferenced: a player database
// entry without one is rare but real, and reading straight through it threw
// out of the render and took the whole sheet down rather than dropping the one
// player nothing can be said about.
const eligibleForAny = (player, slots) => slots.some((slot) => slotAdmits(slot, player));

/**
 * `entries` narrowed down to the ones with a resolvable player and (when
 * `eligibleSlots` isn't null) eligibility for at least one label in it. This
 * is exported so a caller's collapsed handle (BestAvailableHandle) can build
 * its own count off the same rule this component renders by - see
 * `countAvailable` below for the "n left" figure specifically.
 *
 * `ownership` is optional and defaults to no ownership filtering at all, which
 * is what keeps `countAvailable` below (and the draft's unfiltered list)
 * reading exactly as they did before the FILTERS chip existed. Callers that
 * show the chip pass their scope so the count in a subtitle and the rows under
 * it can't disagree.
 */
export function filterBestAvailable({ entries, playerInfo, eligibleSlots, ownership, rosterInfo, myDisplayName }) {
    return entries
        .map((entry) => ({ entry, player: playerInfo[playerId(entry)] }))
        .filter(({ player }) => Boolean(player))
        .filter(({ player }) => eligibleSlots === null || eligibleForAny(player, eligibleSlots))
        .filter(
            ({ entry, player }) =>
                !ownership ||
                matchesOwnership({ ownership, player, playerId: playerId(entry), rosterInfo, myDisplayName }),
        );
}

/**
 * How many eligible entries are still unrostered - the number a collapsed
 * handle shows as "{n} left".
 *
 * `ownership` is optional and only narrows further: an unrostered player is
 * `available`, which every scope that has ever shipped has on, so passing the
 * draft handle's scope changes this count only when a filter the user actually
 * touched (rookies only) says it should.
 */
export function countAvailable({ entries, playerInfo, rosterInfo, eligibleSlots, ownership, myDisplayName }) {
    return filterBestAvailable({ entries, playerInfo, eligibleSlots, ownership, rosterInfo, myDisplayName }).filter(
        ({ entry }) => !isTaken(rosterInfo, playerId(entry)),
    ).length;
}

/** Characters typed before the player database is searched - below this every match is noise. */
export const MIN_DATABASE_QUERY = 3;

/** How many database matches to show at most - the list is a way out, not a browser. */
const MAX_DATABASE_MATCHES = 25;

const nameMatches = (player, needle) => Boolean(player.full_name) && player.full_name.toLowerCase().includes(needle);

/**
 * Players from the whole loaded database whose name contains `query`, for
 * when the one you want to start is not in the rank list. Rank list players
 * are left out (they already show above, in list order), and the same slot
 * eligibility and ownership scope as the list rows apply, so a match can
 * always actually go where the sheet is filling. Retired players (Sleeper's
 * `active: false`) are left out too. Most relevant first, by Sleeper's own
 * `search_rank`.
 */
export function searchPlayerDatabase({
    query,
    entries,
    playerInfo,
    eligibleSlots,
    ownership,
    rosterInfo,
    myDisplayName,
}) {
    const needle = query.trim().toLowerCase();
    if (needle.length < MIN_DATABASE_QUERY) return [];
    const inList = new Set(entries.map(playerId));
    return Object.values(playerInfo)
        .filter(
            (player) =>
                player?.player_id &&
                !inList.has(player.player_id) &&
                player.active !== false &&
                nameMatches(player, needle) &&
                (eligibleSlots === null || eligibleForAny(player, eligibleSlots)) &&
                (!ownership ||
                    matchesOwnership({ ownership, player, playerId: player.player_id, rosterInfo, myDisplayName })),
        )
        .sort((a, b) => (a.search_rank ?? Infinity) - (b.search_rank ?? Infinity))
        .slice(0, MAX_DATABASE_MATCHES);
}

const chipClasses = (active) =>
    `rounded-full px-[11px] py-[7px] font-mono text-[11px] font-semibold tracking-[.08em] ${
        active ? 'bg-mine-chip text-mine' : 'border-line text-ink-quiet border'
    }`;

// The rank-list content shared by the phone sheet and the desktop rail - the
// two render identical rows, only the chrome around them differs (Sheet vs
// AppShell's aside). `eligibleSlots` of null means the Draft use, which ranks
// the whole list and carries no slot chips; an array (Lineup's open slot
// labels) filters to players eligible for at least one of them and adds the
// chip row to narrow further to a single slot. Both carry the FILTERS chip.
// `initialActiveChip` seeds which chip starts pressed - null (ALL) for the
// bottom handle's "every open slot" entry point, a specific label for a
// slot-tap entry that opens already scoped to the tapped slot. It only ever
// matters at mount: LineupPanel remounts this component fresh each time the
// sheet opens (see LineupPanel.jsx), so there is no need for this to be a
// controlled prop that keeps tracking a later change from outside.
const BestAvailable = ({
    entries,
    playerInfo,
    rosterInfo,
    myDisplayName,
    eligibleSlots,
    defaultOwnership = DEFAULT_OWNERSHIP,
    initialActiveChip = null,
    // Optional, like ownership below: LineupPanel controls the chip so it can
    // move it on to the next open slot after each fill. Tested against
    // undefined rather than with `??` as ownership is, because null is a real
    // controlled value here - it means ALL.
    activeChip: controlledActiveChip,
    onActiveChipChange,
    ownership: controlledOwnership,
    onOwnershipChange,
    lineupSet,
    onSelect,
    // The /availability response, or undefined. Optional on purpose: intel is
    // additive, so a caller with none (the Lineup sheet, or a failed fetch)
    // renders exactly the list this component rendered before the feature
    // existed. Only the draft passes it.
    availability,
    // Lineup only: adds a name search that narrows the list and, once a few
    // letters are typed, offers matches from the whole player database below
    // the list's own rows - for starting someone the rank list leaves out.
    searchDatabase = false,
}) => {
    const [localActiveChip, setLocalActiveChip] = useState(initialActiveChip);
    const requestedChip = controlledActiveChip !== undefined ? controlledActiveChip : localActiveChip;
    const setActiveChip = onActiveChipChange ?? setLocalActiveChip;
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [selectedTargetId, setSelectedTargetId] = useState(null);
    // null means "follow the default", so the analyzed pick keeps tracking my
    // next pick as the draft syncs; a number means the user chose one and it
    // stays chosen. Chip taps are client-side - the response carries the whole
    // byPick matrix, so re-answering the list against another pick on the
    // board needs no refetch.
    const [chosenPick, setChosenPick] = useState(null);
    const [query, setQuery] = useState('');
    // Uncontrolled by default so the draft sheet and the desktop rail keep
    // working untouched; LineupPanel controls it instead, because its sheet is
    // mounted only while open and a scope held down here would reset every
    // time the sheet was reopened - which is precisely what "Reset to default"
    // exists to do deliberately. Seeded from `defaultOwnership` rather than the
    // bare constant so an uncontrolled caller on a Rookie-flagged draft still
    // starts scoped to rookies, same as DraftPanel's own controlled state does.
    const [localOwnership, setLocalOwnership] = useState(defaultOwnership);
    const ownership = controlledOwnership ?? localOwnership;
    const setOwnership = onOwnershipChange ?? setLocalOwnership;

    // Intel is joined onto the rows by player id rather than driving them: the
    // rank list is the user's own ordering and the reason they pasted a list,
    // so it keeps its order and the percent chip carries the comparison across
    // rows. A player the corpus has never seen simply has no chip.
    const targetsById = useMemo(
        () => new Map((availability?.targets || []).map((target) => [target.id, target])),
        [availability],
    );

    // Above hooks-order concerns, this must sit before the early return below.
    const atPick =
        chosenPick ?? defaultAnalyzedPick({ myPicks: availability?.myPicks, currentPick: availability?.currentPick });

    // No rank list at all is the normal state for a signed-out user (or one
    // who hasn't pasted anything yet), not an edge case of an otherwise-full
    // list - so it gets its own plain message rather than an empty list under
    // a chip row that filters nothing.
    //
    // It no longer tells the reader to go somewhere else, because it no longer
    // has to: the sheet's own header carries the rank-list switcher, so
    // choosing a saved list or starting a new one both happen from here. The
    // old copy ("paste one in the Ranks section") was written when this sheet
    // could not be opened at all without a list already loaded.
    const noList = entries.length === 0;
    if (noList && !searchDatabase) {
        return (
            <p className="text-ink-muted m-0 flex min-h-11 items-center px-4 text-sm">
                No rank list selected - pick one from the switcher above, or start a new one.
            </p>
        );
    }

    const chipLabels = eligibleSlots ? [...new Set(eligibleSlots)] : [];
    // A chip whose last open slot was just filled drops out of the row; the
    // list widens back to ALL rather than staying narrowed by a chip that is
    // no longer there to un-press.
    const activeChip = chipLabels.includes(requestedChip) ? requestedChip : null;
    const narrowedSlots = eligibleSlots && activeChip ? [activeChip] : eligibleSlots;
    // The ownership scope applies to both uses. It used to be lineup-only -
    // the draft sheet showed the whole ranked board with drafted players left
    // in and marked `Taken` - but during a draft that is most of the list, and
    // the question the sheet answers there is the same one it answers on the
    // lineup: who can I still have? Yours plus unowned by default, everyone
    // else's a checkbox away.
    const needle = searchDatabase ? query.trim().toLowerCase() : '';
    const rows = filterBestAvailable({
        entries,
        playerInfo,
        eligibleSlots: narrowedSlots,
        ownership,
        rosterInfo,
        myDisplayName,
    }).filter(({ player }) => !needle || nameMatches(player, needle));
    const databaseRows = searchDatabase
        ? searchPlayerDatabase({
              query,
              entries,
              playerInfo,
              eligibleSlots: narrowedSlots,
              ownership,
              rosterInfo,
              myDisplayName,
          })
        : [];
    const searchingDatabase = searchDatabase && needle.length >= MIN_DATABASE_QUERY;

    // Pushed in place rather than opened as a second Sheet - on a phone this
    // list is already inside one, and a sheet on a sheet reads as a
    // replacement with no way back.
    const selectedTarget = selectedTargetId && targetsById.get(selectedTargetId);
    if (selectedTarget) {
        return (
            <IntelDetail
                target={selectedTarget}
                board={availability.board}
                atPick={atPick}
                threshold={availability.signalThreshold}
                onBack={() => setSelectedTargetId(null)}
            />
        );
    }

    // One candidate row - a rank list entry, or a database match from the
    // search (which has no rank, so its ordinal is a dash).
    const renderRow = ({ id, player, ordinal }) => {
        const taken = isTaken(rosterInfo, id);
        const rosteredByName = rosteredBy(rosterInfo, id);
        const isMine = taken && rosteredByName === myDisplayName;
        // "Taken" means taken *from you* - rostered by somebody
        // else. Your own players are the whole point of the lineup
        // sheet: those are the ones you can actually start, so they
        // keep their Add action rather than being greyed out with
        // everyone else's. Same rule PlayerInfoItem has always used
        // (`!taken || isMine`). On the draft sheet this changes
        // nothing, because that sheet passes no onSelect at all.
        const unavailable = taken && !isMine;
        // Already filling one of your slots. Adding them again
        // would silently move them out of the slot they are in -
        // the fill path writes the id into the tapped slot without
        // checking the rest of the lineup - so the row says so and
        // offers nothing to tap. `lineupSet` is optional: the
        // draft's read-only sheet has no lineup to compare against
        // and passes none.
        const started = Boolean(lineupSet) && isInLineup(lineupSet, id);
        const accessibleName = playerAccessibleName({
            player,
            taken,
            rosteredByName,
            isMine,
            started,
            // No return date: this list has no values to read one
            // from, same as the lineup slot rows.
            injury: injuryAccessibleText(player, null),
        });

        const target = targetsById.get(id);
        const survival = survivalAt(target, atPick);
        // The row only becomes tappable when there is something
        // behind the tap. `onSelect` rules it out too: that caller
        // (the Lineup sheet) puts an Add button inside the row, and
        // a button inside a button is invalid.
        const opensDetail = Boolean(target) && !onSelect;

        return (
            <li key={id}>
                <ListRow
                    as={opensDetail ? 'button' : 'div'}
                    onClick={opensDetail ? () => setSelectedTargetId(id) : undefined}
                    label={
                        opensDetail && survival != null
                            ? `${accessibleName}, ${Math.round(survival * 100)}% to last to pick ${atPick}`
                            : accessibleName
                    }
                    ordinal={ordinal}
                    ordinalWidth="20px"
                    ordinalClassName="text-right text-[12px] text-ink-muted"
                    name={player.full_name}
                    nameTone={unavailable ? 'muted' : 'default'}
                    // Plain, not the Ranks row's tappable variant:
                    // this row is sometimes a button itself and a
                    // button cannot nest one. The detail goes on
                    // the meta line instead, which has the room the
                    // Ranks meta line measurably does not.
                    nameAfter={<InjuryTag player={player} />}
                    flag={isMine ? { text: 'YOU', tone: 'mine' } : undefined}
                    meta={
                        <>
                            <span>{player.team ? player.team : 'FA'}</span>
                            <span> · </span>
                            <span>{taken ? `rostered by ${rosteredByName}` : 'free agent'}</span>
                            {injuryDetail(player, null) && (
                                <>
                                    <span> · </span>
                                    <span className="text-warn">{injuryDetail(player, null)}</span>
                                </>
                            )}
                        </>
                    }
                    trailing={
                        <>
                            {/* The one number worth comparing across
                                    rows, so it stays a number. Absent
                                    rather than defaulted when there is no
                                    read - a confident 100% the data does
                                    not support is the §3g bug. */}
                            {target &&
                                (survival == null ? (
                                    <span className="text-ink-dim w-[52px] shrink-0 text-center font-mono text-[11px]">
                                        —
                                    </span>
                                ) : (
                                    <span
                                        className={`w-[52px] shrink-0 rounded-full py-1 text-center font-mono text-[12px] font-semibold tabular-nums ${survivalTone(survival)} ${survivalBand(survival)}`}
                                    >
                                        {Math.round(survival * 100)}%
                                    </span>
                                ))}
                            <PositionTag position={player.position} />
                            {unavailable ? (
                                <span className="text-ink-quiet shrink-0 font-mono text-[11px] font-semibold">
                                    Taken
                                </span>
                            ) : (
                                onSelect && (
                                    <button
                                        type="button"
                                        disabled={started}
                                        onClick={() => {
                                            onSelect(player);
                                            // The sheet moves on to the next open slot,
                                            // so the name just found has done its job.
                                            setQuery('');
                                        }}
                                        className="bg-mine-chip text-mine shrink-0 rounded-full px-[11px] py-1.5 font-mono text-[11px] font-semibold disabled:opacity-50"
                                    >
                                        {started ? 'Started' : 'Add'}
                                    </button>
                                )
                            )}
                        </>
                    }
                />
            </li>
        );
    };

    const hasIntel = Boolean(availability);
    const hasReads = hasIntel && targetsById.size > 0;

    return (
        <div className="flex flex-col gap-3">
            {hasIntel && (
                <div className="flex flex-col gap-1.5 px-2 pt-2">
                    <div className="flex items-center justify-between px-0.5">
                        <span className="text-ink text-[13px] font-semibold">Still there at…</span>
                        <IntelKey />
                    </div>
                    {hasReads ? (
                        <IntelPickSelector
                            board={availability.board}
                            selected={atPick}
                            onSelect={setChosenPick}
                            currentPick={availability.currentPick}
                        />
                    ) : (
                        // The deliberate "no reads yet" state (§3e): a 200 with
                        // a resolved board and no targets. Not a failure, and
                        // not something to render as one.
                        <p className="text-ink-muted m-0 text-[13px] leading-snug">
                            No reads yet — none of your leaguemates’ drafts have been seen for these players.
                        </p>
                    )}
                </div>
            )}
            {/* Only the slot chips scroll, and only the lineup has any: the
                draft list has no slot to be eligible for, so there this is the
                FILTERS chip alone. FILTERS is pinned to the end because it is
                how you get rows back when the list looks empty - it must not
                be the thing that has scrolled out of sight when that happens.
                A lineup with six distinct slot labels overflows any phone
                width, so wrapping the whole row instead just left the divider
                stranded mid-air. */}
            <div className="flex items-stretch gap-2 px-2 pt-2">
                {eligibleSlots && (
                    <>
                        <div className="no-scrollbar flex min-w-0 flex-1 gap-2 overflow-x-auto">
                            <button
                                type="button"
                                className={`shrink-0 ${chipClasses(activeChip === null)}`}
                                onClick={() => setActiveChip(null)}
                            >
                                ALL
                            </button>
                            {chipLabels.map((label) => (
                                <button
                                    key={label}
                                    type="button"
                                    className={`shrink-0 ${chipClasses(activeChip === label)}`}
                                    onClick={() => setActiveChip(label)}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                        {/* Divided off from the slot chips because it filters a
                            different axis: those narrow *where* a player could
                            go, this narrows *whether you can have them*. */}
                        <span className="bg-line my-0.5 w-px shrink-0" />
                    </>
                )}
                <OwnershipFilters
                    ownership={ownership}
                    onChange={setOwnership}
                    isOpen={filtersOpen}
                    onToggle={() => setFiltersOpen((open) => !open)}
                    defaultOwnership={defaultOwnership}
                />
            </div>
            {/* Distinct from the "no rank list yet" message above: there is a
                list, it just has nothing left in it once the chips and the
                ownership scope are applied. Saying so beats an empty box under
                a row of controls the user just touched. */}
            {searchDatabase && (
                <div className="px-2">
                    <input
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Search by name, or any player"
                        aria-label="Search players"
                        className="border-line text-ink bg-raised-2 rounded-row w-full border px-3 py-2 text-sm"
                    />
                </div>
            )}
            {rows.length === 0 && !(searchingDatabase && noList) && (
                <p className="text-ink-muted m-0 flex min-h-11 items-center px-4 text-sm">
                    {noList
                        ? 'No rank list selected - pick one from the switcher above, or type a name to search every player.'
                        : needle
                          ? 'No one in this list matches that name.'
                          : eligibleSlots
                            ? 'Nothing in this list fits - try another slot chip, or widen FILTERS.'
                            : 'Nothing in this list is left - widen FILTERS to see rostered players.'}
                </p>
            )}
            {rows.length > 0 && (
                <ul className="flex flex-col gap-0.5 px-2 py-2.5">
                    {rows.map(({ entry, player }) =>
                        renderRow({ id: playerId(entry), player, ordinal: entry.ranking }),
                    )}
                </ul>
            )}
            {searchingDatabase && (
                <div className="flex flex-col">
                    <p className="text-ink-quiet m-0 px-4 font-mono text-[11px] font-semibold tracking-[.08em] uppercase">
                        Not in this list
                    </p>
                    {databaseRows.length === 0 ? (
                        <p className="text-ink-muted m-0 flex min-h-11 items-center px-4 text-sm">
                            No other players match that name for this slot.
                        </p>
                    ) : (
                        <ul aria-label="Other players" className="flex flex-col gap-0.5 px-2 py-2.5">
                            {databaseRows.map((player) => renderRow({ id: player.player_id, player, ordinal: '—' }))}
                        </ul>
                    )}
                </div>
            )}
        </div>
    );
};

export default BestAvailable;
