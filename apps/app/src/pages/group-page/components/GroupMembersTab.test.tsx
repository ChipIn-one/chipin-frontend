import { screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';

import { groupUser, testGroup } from 'test/groupFixtures';
import { renderWithQueryClient } from 'test/renderWithQueryClient';

import { GroupMembersTab } from './GroupMembersTab';

import 'i18n/index';

const owner = groupUser('owner', 'Alice');
const member = groupUser('member', 'Bob');

test('the members section header counts the members and names their list', () => {
    const group = testGroup('group-1', {
        creator: owner,
        members: [
            { user: owner, balancesByCurrency: {} },
            { user: member, balancesByCurrency: {} },
        ],
    });

    renderWithQueryClient(<GroupMembersTab group={group} />);

    const heading = screen.getByRole('heading', { name: 'Members · 2' });
    const section = screen.getByRole('region', { name: 'Members · 2' });

    expect(section.contains(heading)).toBe(true);
    expect(within(section).getByText('Alice')).toBeTruthy();
    expect(within(section).getByText('Bob')).toBeTruthy();
    expect(within(section).getAllByText('Owner')).toHaveLength(1);
});
