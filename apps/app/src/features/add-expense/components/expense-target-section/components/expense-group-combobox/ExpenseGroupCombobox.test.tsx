import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { Group } from 'api/chipin.types';
import { useAuthStore } from 'store/authStore';
import { useExpenseModalStore } from 'store/expenseModalStore';
import { seedGroupsList } from 'test/groupsList';

import { ExpenseGroupCombobox } from './ExpenseGroupCombobox';

const group = {
    id: 'group-1',
    name: 'Weekend Trip',
    inviteToken: 'invite-token',
    description: null,
    creator: {
        id: 'user-1',
        email: 'alice@example.com',
        displayName: 'Alice',
        firstName: 'Alice',
        lastName: null,
        picture: null,
        createdAt: 1,
        updatedAt: 1,
    },
    members: [],
    createdAt: 1,
    updatedAt: 1,
    coverUrl: 'https://cdn.example.com/group.webp',
    simplifyDebts: true,
    type: 'OTHER',
    role: 'OWNER',
    status: 'ACTIVE',
    lastUsedCurrency: null,
    recentActivities: { items: [], nextCursor: null },
} satisfies Group;

class LoadedImage {
    complete = true;
    naturalWidth = 1;
    src = '';

    addEventListener(): void {}

    removeEventListener(): void {}
}

beforeEach(() => {
    vi.stubGlobal('Image', LoadedImage);
    useExpenseModalStore.getState().reset();
    useExpenseModalStore.setState({ groupId: group.id });
    useAuthStore.setState({ status: 'authenticated' });
    seedGroupsList([group]);
});

afterEach(() => {
    vi.unstubAllGlobals();
});

test('shows the selected group cover as its avatar, decorative next to the name', async () => {
    const { container } = render(<ExpenseGroupCombobox />);

    await waitFor(() =>
        expect(container.querySelector('img')?.getAttribute('src')).toBe(group.coverUrl),
    );
    expect(screen.getByText(group.name)).toBeTruthy();
    expect(screen.queryByRole('img', { name: group.name })).toBeNull();
});
