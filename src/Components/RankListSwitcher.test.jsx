import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RankListSwitcher from './RankListSwitcher';

// The switcher's own popover used to be an `absolute top-full` panel: anchored
// under the trigger, inside the sheet header that holds it, with no idea how
// much screen was left below. A sheet with little in it - a slot with no
// candidates, "best available" before any list has been chosen - sits low, so
// the list of lists opened off the bottom of the screen and most of it could
// not be reached. It renders through the shared Popover now, which measures
// the space, flips above the trigger when there is more of it there, clamps to
// a scrollable max-height, and portals out of the sheet's clipping body.
//
// Placement itself is geometry and jsdom has no layout, so what is asserted
// here is the structural half that makes it possible: the panel is not inside
// the container that would clip it.

const savedRankLists = {
    default: { pretty_name: '-- Select saved ranks list', route_name: 'default' },
    my_rankings: { pretty_name: 'My Rankings', route_name: 'my_rankings', rank_list: [1, 2, 3] },
    superflex: { pretty_name: 'Superflex', route_name: 'superflex', rank_list: [1] },
};

const renderSwitcher = (overrides = {}) => {
    const props = {
        savedRankLists,
        savedRankListsLoading: false,
        signedIn: true,
        rankListId: null,
        onSelect: vi.fn(),
        onPasteNew: vi.fn(),
        sessionCount: 12,
        ...overrides,
    };
    // The clipping ancestor a sheet body is: an absolutely positioned panel
    // inside this is cut off at its edge.
    const { container } = render(
        <div style={{ overflowY: 'auto', height: '100px' }}>
            <RankListSwitcher {...props} />
        </div>,
    );
    return { ...props, container };
};

const open = async (user) => {
    await user.click(screen.getByRole('button', { name: /^Rank list/ }));
    return screen.getByRole('dialog', { name: 'Choose rank list' });
};

describe('RankListSwitcher', () => {
    it('escapes the scroller it is rendered inside rather than being clipped by it', async () => {
        const user = userEvent.setup();
        const { container } = renderSwitcher();

        const popover = await open(user);

        expect(container.contains(popover)).toBe(false);
        expect(popover.parentElement).toBe(document.body);
    });

    it('lists the session list and every saved one, and reports the choice', async () => {
        const user = userEvent.setup();
        const { onSelect } = renderSwitcher();

        const popover = await open(user);
        // An unnamed session list is the only one that still needs its own row.
        expect(within(popover).getByText('Unsaved list')).toBeVisible();
        expect(within(popover).getByText('12 players')).toBeVisible();
        expect(within(popover).getByText('My Rankings')).toBeVisible();
        // The placeholder entry is RanksPanel's "nothing selected", not a list.
        expect(within(popover).queryByText(/Select saved ranks list/)).toBeNull();

        await user.click(within(popover).getByText('Superflex'));
        expect(onSelect).toHaveBeenCalledWith('superflex');
        expect(screen.queryByRole('dialog', { name: 'Choose rank list' })).toBeNull();
    });

    it('names the list in use instead of "Current list", and highlights its row', async () => {
        const user = userEvent.setup();
        const { onSelect } = renderSwitcher({ sessionListId: 'my_rankings', sessionCount: 4 });

        expect(screen.getByRole('button', { name: 'Rank list: My Rankings' })).toBeVisible();
        const popover = await open(user);
        expect(within(popover).queryByText('Current list')).toBeNull();
        expect(within(popover).queryByText('Unsaved list')).toBeNull();
        const active = within(popover).getByRole('button', { current: true });
        expect(active).toHaveTextContent('My Rankings');
        // The live session's count, not the saved copy's three.
        expect(active).toHaveTextContent('4 players');

        // Choosing the list in use keeps reading the live session copy.
        await user.click(active);
        expect(onSelect).toHaveBeenCalledWith(null);
    });

    it('highlights a different saved list once one is chosen', async () => {
        const user = userEvent.setup();
        renderSwitcher({ sessionListId: 'my_rankings', rankListId: 'superflex' });

        expect(screen.getByRole('button', { name: 'Rank list: Superflex' })).toBeVisible();
        const popover = await open(user);
        expect(within(popover).getByRole('button', { current: true })).toHaveTextContent('Superflex');
    });

    it('asks for a list when nothing is loaded', async () => {
        const user = userEvent.setup();
        renderSwitcher({ sessionCount: 0 });

        expect(screen.getByRole('button', { name: 'Rank list: Choose a list' })).toBeVisible();
        const popover = await open(user);
        expect(within(popover).queryByText('Unsaved list')).toBeNull();
    });

    it('closes on Escape and on a click outside it', async () => {
        const user = userEvent.setup();
        renderSwitcher();

        await open(user);
        await user.keyboard('{Escape}');
        expect(screen.queryByRole('dialog', { name: 'Choose rank list' })).toBeNull();

        await open(user);
        await user.click(document.body);
        expect(screen.queryByRole('dialog', { name: 'Choose rank list' })).toBeNull();
    });
});

describe('RankListSwitcher saved dates', () => {
    it('lists the newest save first and shows its date under the name', async () => {
        const user = userEvent.setup();
        const thisYear = new Date().getFullYear();
        renderSwitcher({
            savedRankLists: {
                default: savedRankLists.default,
                older: {
                    pretty_name: 'Older',
                    route_name: 'older',
                    rank_list: [1],
                    saved_at: new Date(thisYear, 0, 5).getTime(),
                },
                undated: { pretty_name: 'Undated', route_name: 'undated', rank_list: [1] },
                newer: {
                    pretty_name: 'Newer',
                    route_name: 'newer',
                    rank_list: [1, 2],
                    saved_at: new Date(thisYear, 0, 9).getTime(),
                },
            },
        });

        const dialog = await open(user);
        const names = within(dialog)
            .getAllByRole('button')
            .map((button) => button.textContent);

        expect(names.findIndex((text) => text.startsWith('Newer'))).toBeLessThan(
            names.findIndex((text) => text.startsWith('Older')),
        );
        expect(names.findIndex((text) => text.startsWith('Older'))).toBeLessThan(
            names.findIndex((text) => text.startsWith('Undated')),
        );
        expect(within(dialog).getByText('2 players · Jan 9')).toBeInTheDocument();
        // An undated list shows its count alone, not a made-up date.
        expect(names.find((text) => text.startsWith('Undated'))).toBe('Undated1 players');
    });
});
