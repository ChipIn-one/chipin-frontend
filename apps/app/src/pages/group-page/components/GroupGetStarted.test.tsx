// #1180 (boards o1180-Phone f and g): someone joined, the first expense, the Done sheet, and the
// group header meta.
import { useState } from 'react';
import { Theme } from '@radix-ui/themes';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test } from 'vitest';

import { i18n } from 'i18n';
import { useExpenseModalStore } from 'store/expenseModalStore';
import { usePinnedPrimaryStore } from 'store/pinnedPrimaryStore';
import { groupUser, testGroup } from 'test/groupFixtures';

import { GroupDoneSheet } from './GroupDoneSheet';
import { GroupFirstExpense, GroupFirstExpenseBar } from './GroupFirstExpense';
import { joinedMemberOf } from './groupGetStarted';
import { useGroupMeta } from './useGroupMeta';

const alex = groupUser('alex', 'Alex');
const sam = groupUser('sam', 'Sam');
const riley = groupUser('riley', 'Riley');

const lisbon = testGroup('lisbon', {
    name: 'Lisbon trip',
    creator: alex,
    members: [
        { user: alex, balancesByCurrency: {} },
        { user: sam, balancesByCurrency: {} },
    ],
});

beforeEach(async () => {
    await i18n.changeLanguage('en');
    useExpenseModalStore.setState({ isOpened: false });
});

describe('#1180 joinedMemberOf', () => {
    test('names the last other member in list order (no join time on the group)', () => {
        const three = testGroup('three', {
            creator: alex,
            members: [
                { user: alex, balancesByCurrency: {} },
                { user: sam, balancesByCurrency: {} },
                { user: riley, balancesByCurrency: {} },
            ],
        });

        expect(joinedMemberOf(three, alex.id)?.displayName).toBe('Riley');
        // The user is never the one who joined.
        expect(joinedMemberOf(three, riley.id)?.displayName).toBe('Sam');
    });

    test('nobody while the user is alone', () => {
        const solo = testGroup('solo', {
            creator: alex,
            members: [{ user: alex, balancesByCurrency: {} }],
        });

        expect(joinedMemberOf(solo, alex.id)).toBeNull();
    });
});

describe('#1180 someone joined', () => {
    test('a success banner names who joined; the guide is at 2 of 3 and step 3 opens the expense editor', async () => {
        const user = userEvent.setup();
        render(
            <Theme>
                <GroupFirstExpense group={lisbon} joinedMember={sam} canAddExpense />
            </Theme>,
        );

        const banner = screen.getByRole('status');
        expect(banner.textContent).toContain('Sam joined Lisbon trip');
        expect(banner.textContent).toContain('You can split costs now.');
        const guide = screen.getByRole('region', { name: 'Get started' });
        expect(within(guide).getByText('2 of 3')).toBeTruthy();
        expect(within(guide).getByText('Sam joined')).toBeTruthy();
        expect(within(guide).getByText('Split it with everyone in the group')).toBeTruthy();

        await user.click(within(guide).getByRole('button', { name: /Add the first expense/ }));
        expect(useExpenseModalStore.getState().isOpened).toBe(true);
    });

    test('in Russian the banner quotes the group', async () => {
        await i18n.changeLanguage('ru');
        render(<GroupFirstExpense group={lisbon} joinedMember={sam} canAddExpense />);

        expect(screen.getByRole('status').textContent).toContain(
            'Sam теперь в группе «Lisbon trip»',
        );
    });

    test('without Add expense available the step is not a button', () => {
        render(<GroupFirstExpense group={lisbon} joinedMember={sam} canAddExpense={false} />);

        expect(screen.queryByRole('button')).toBeNull();
    });

    test('the pinned primary Add the first expense opens the expense editor', async () => {
        const user = userEvent.setup();
        render(<GroupFirstExpenseBar />);

        const primary = screen.getByRole('button', { name: 'Add the first expense' });
        expect(primary.dataset.variant).toBe('primary');
        await user.click(primary);
        expect(useExpenseModalStore.getState().isOpened).toBe(true);
    });

    test('while the pinned primary shows, the tab-bar FAB is told to hide (one primary)', () => {
        const { unmount } = render(<GroupFirstExpenseBar />);
        expect(usePinnedPrimaryStore.getState().count).toBe(1);

        unmount();
        expect(usePinnedPrimaryStore.getState().count).toBe(0);
    });
});

describe('#1180 Done', () => {
    test("You're all set names who sees the expense; Done closes it; no field takes the focus", async () => {
        const user = userEvent.setup();
        const DoneHarness = () => {
            const [open, setOpen] = useState(true);

            return (
                <Theme>
                    <GroupDoneSheet open={open} onOpenChange={setOpen} memberName="Sam" />
                </Theme>
            );
        };
        render(<DoneHarness />);

        const dialog = screen.getByRole('dialog', { name: "You're all set" });
        expect(
            within(dialog).getByText('Sam sees the expense. Balances update as you add more.'),
        ).toBeTruthy();
        expect(within(dialog).getByTestId('success-scene').getAttribute('aria-hidden')).toBe(
            'true',
        );
        expect(document.activeElement?.tagName).not.toBe('INPUT');

        await user.click(within(dialog).getByRole('button', { name: 'Done' }));
        expect(screen.queryByRole('dialog')).toBeNull();
    });
});

describe('#1180 group header meta', () => {
    const Meta = ({ type }: { type: 'TRIP' | 'OTHER' }) => (
        <span>{useGroupMeta(testGroup('meta', { creator: alex, type }))}</span>
    );

    test('"1 member · Trip" with a type; the member count alone for Other', async () => {
        const { rerender } = render(<Meta type="TRIP" />);
        expect(screen.getByText('1 member · Trip')).toBeTruthy();

        rerender(<Meta type="OTHER" />);
        expect(screen.getByText('1 member')).toBeTruthy();

        await i18n.changeLanguage('ru');
        rerender(<Meta type="TRIP" />);
        expect(screen.getByText('1 участник · Поездка')).toBeTruthy();
    });
});
