import { useRef, useState } from 'react';
import Popover from './Popover';
import { savedDateLabel, sortByMostRecent } from '../lib/savedRankLists.js';

const DEFAULT_ROUTE_NAME = 'default';

// The outlined pill rendered in a Sheet's header (via its `headerAction`
// slot) that lets the Lineup sheet read a different rank list than the one
// Ranks is currently editing. `rankListId` is null for "the live session
// list" (whatever RanksPanel currently has in rankingPlayersIdsList) or a
// saved list's route_name; `onSelect` re-scopes in place without closing the
// sheet - the caller (LineupPanel) is what actually re-filters the rows, this
// component only reports the choice.
const RankListSwitcher = ({
    savedRankLists,
    savedRankListsLoading,
    signedIn,
    rankListId,
    onSelect,
    onPasteNew,
    sessionCount,
    sessionListId = null,
    sessionLabel = 'Unsaved list',
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const buttonRef = useRef(null);

    // The placeholder-only entry (route_name 'default') is RanksPanel's
    // "nothing selected yet" state, not a real saved list - it never belongs
    // in this switcher. Signed-out users never have anything else in
    // savedRankLists (see App.loadSavedRankLists), so filtering it out here
    // is also what makes "signed out shows only the session list" true
    // without a separate branch for it.
    const savedEntries = sortByMostRecent(
        Object.values(savedRankLists || {}).filter((list) => list.route_name !== DEFAULT_ROUTE_NAME),
    );

    // `sessionListId` is the saved list the live session list was loaded from
    // (or saved as), or null when the session list has no name. When it has
    // one, the session list *is* that saved list: there is no separate
    // "Current list" row, and that list's own row is the one highlighted.
    const sessionList = sessionListId ? savedRankLists?.[sessionListId] : null;
    const hasNamedSession = Boolean(sessionList);
    const selectedId = rankListId ?? (hasNamedSession ? sessionListId : null);
    // Only an unsaved paste still needs a row of its own - otherwise there is
    // nothing to pick it by.
    const showSessionRow = !hasNamedSession && sessionCount > 0;
    const emptyLabel = 'Choose a list';

    let currentLabel;
    if (selectedId) {
        currentLabel = savedRankLists?.[selectedId]?.pretty_name ?? sessionLabel;
    } else {
        currentLabel = sessionCount > 0 ? sessionLabel : emptyLabel;
    }

    const select = (id) => {
        // Picking the list the session is already using goes back to the
        // live session copy rather than the saved snapshot, so edits made on
        // Ranks since loading it still count here.
        onSelect(hasNamedSession && id === sessionListId ? null : id);
        setIsOpen(false);
    };

    const rowNameClass = (active) => `truncate text-[13px] font-semibold ${active ? 'text-ink' : 'text-ink-muted'}`;
    const rowDotClass = (active) => `h-1.5 w-1.5 shrink-0 rounded-full ${active ? 'bg-mine' : 'bg-transparent'}`;

    return (
        <div className="relative shrink-0">
            {/* aria-label rather than letting the accessible name fall out of
                the visible text: that text is "{current list name}" alone,
                which collides with the popover's own row for the same list
                (both would read as a button named e.g. "My Rankings") once
                the popover is open. */}
            <button
                type="button"
                ref={buttonRef}
                aria-expanded={isOpen}
                aria-label={`Rank list: ${currentLabel}`}
                onClick={() => setIsOpen((open) => !open)}
                className={`flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-[12px] font-semibold ${
                    isOpen ? 'bg-mine-chip border-mine text-mine' : 'border-line text-ink-muted'
                }`}
            >
                <span className="max-w-[110px] truncate" aria-hidden="true">
                    {currentLabel}
                </span>
                <span className="text-[9px]" aria-hidden="true">
                    {isOpen ? '▴' : '▾'}
                </span>
            </button>
            {/* The shared Popover, not an `absolute top-full` panel of its own.
                This pill sits in a Sheet header, and a sheet with little in it
                (a slot with no candidates, "best available" before any list is
                chosen) is short - so its header sits near the bottom of the
                screen and a panel anchored below the trigger ran off the
                viewport with most of the lists unreachable. Popover measures
                the space, flips above the trigger when there is more of it
                there, and clamps to a scrollable max-height either way. It
                also portals to `body`, which the sheet's own
                `overflow-y-auto` body requires - and it is the third and last
                copy of the outside-click/Escape dance to fold into it. */}
            {isOpen && (
                <Popover triggerRef={buttonRef} onClose={() => setIsOpen(false)} label="Choose rank list" width={236}>
                    {showSessionRow && (
                        <button
                            type="button"
                            onClick={() => select(null)}
                            className="flex w-full items-center gap-2.5 rounded-lg p-2.5 text-left"
                        >
                            <span className={rowDotClass(selectedId === null)} />
                            <span className="flex min-w-0 flex-col">
                                <span className={rowNameClass(selectedId === null)}>{sessionLabel}</span>
                                <span className="text-ink-quiet font-mono text-[10px]">{sessionCount} players</span>
                            </span>
                        </button>
                    )}
                    {signedIn && savedRankListsLoading && (
                        <p className="text-ink-dim m-0 px-2.5 py-2 font-mono text-[10px]">Loading your lists…</p>
                    )}
                    {signedIn &&
                        !savedRankListsLoading &&
                        savedEntries.map((list) => {
                            const date = savedDateLabel(list.saved_at);
                            const active = selectedId === list.route_name;
                            // The list in use shows the live session's count,
                            // which can differ from the saved copy's.
                            const count = active && rankListId === null ? sessionCount : (list.rank_list || []).length;
                            return (
                                <button
                                    key={list.route_name}
                                    type="button"
                                    aria-current={active ? 'true' : undefined}
                                    onClick={() => select(list.route_name)}
                                    className={`flex w-full items-center gap-2.5 rounded-lg p-2.5 text-left ${
                                        active ? 'bg-mine-chip' : ''
                                    }`}
                                >
                                    <span className={rowDotClass(active)} />
                                    <span className="flex min-w-0 flex-col">
                                        <span className={rowNameClass(active)}>{list.pretty_name}</span>
                                        <span className="text-ink-quiet font-mono text-[10px]">
                                            {count} players
                                            {date && ` · ${date}`}
                                        </span>
                                    </span>
                                </button>
                            );
                        })}
                    <div className="bg-line mx-1.5 my-1 h-px" />
                    <button
                        type="button"
                        onClick={() => {
                            onPasteNew();
                            setIsOpen(false);
                        }}
                        className="text-mine w-full rounded-lg p-2.5 text-left text-[13px] font-semibold"
                    >
                        New list
                    </button>
                </Popover>
            )}
        </div>
    );
};

export default RankListSwitcher;
