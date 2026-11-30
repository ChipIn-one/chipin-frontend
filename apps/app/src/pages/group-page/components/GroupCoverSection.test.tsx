import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, test, vi } from 'vitest';

import type { Group } from 'api/chipin.types';

import { GroupCoverSection } from './GroupCoverSection';

import styles from './GroupCoverSection.module.css';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('components/modals', importOriginal =>
    importOriginal<typeof import('components/modals')>().then(modals => ({
        ...modals,
        CreateUpdateGroupModal: ({ children }: { children: React.ReactNode }) => children,
    })),
);

const creator = {
    id: 'user-1',
    email: 'alice@example.com',
    displayName: 'Alice',
    firstName: 'Alice',
    lastName: null,
    picture: null,
    createdAt: 1,
    updatedAt: 1,
};

const group = {
    id: 'group-1',
    name: 'Vietnam',
    inviteToken: 'invite-token',
    description: 'Trip expenses',
    creator,
    members: [{ user: creator, balancesByCurrency: {} }],
    createdAt: 1,
    updatedAt: 1,
    coverUrl: 'https://cdn.example.com/group.webp',
    simplifyDebts: true,
    role: 'OWNER',
    status: 'ACTIVE',
    lastUsedCurrency: null,
    recentActivities: { items: [], nextCursor: null },
} satisfies Group;

test('opens group editing from a pencil action', () => {
    const { container } = render(
        <MemoryRouter>
            <GroupCoverSection group={group} isLoading={false} />
        </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: 'modal.titleEdit' })).toBeTruthy();
    expect(container.querySelector('svg.lucide-pencil')).toBeTruthy();
    expect(container.querySelector('svg.lucide-settings')).toBeNull();
});

test('keeps the group title readable over a cover in the light theme', () => {
    render(
        <MemoryRouter>
            <GroupCoverSection group={group} isLoading={false} />
        </MemoryRouter>,
    );

    // The heading sits in the cover wrapper marked as having a cover, which sets the
    // `--cp-media-on` text colour in GroupCoverSection.module.css (jsdom applies no CSS Modules).
    const heading = screen.getByRole('heading', { name: group.name });

    expect(heading.closest('[data-has-cover]')?.getAttribute('data-has-cover')).toBe('true');
});

test('keeps group details without member actions inside the hero', () => {
    render(
        <MemoryRouter>
            <GroupCoverSection group={group} isLoading={false} />
        </MemoryRouter>,
    );

    expect(screen.getByText(group.description)).toBeTruthy();
    expect(screen.getByText('dashboard:groupsCard.members')).toBeTruthy();
    expect(screen.queryByTestId('group-avatar')).toBeNull();
    expect(screen.queryByRole('button', { name: 'common:buttons.settleUp' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'common:buttons.addExpense' })).toBeNull();
    expect(screen.getByRole('button', { name: 'buttons.back' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'common:buttons.invitePeople' })).toBeNull();
});

test('uses the shared image fallback when cover is missing', () => {
    render(
        <MemoryRouter>
            <GroupCoverSection group={{ ...group, coverUrl: null }} isLoading={false} />
        </MemoryRouter>,
    );

    expect(screen.queryByAltText('page.coverAlt')).toBeNull();
    expect(screen.getByText('media.noImage')).toBeTruthy();
    expect(
        screen
            .getByRole('heading', { name: group.name })
            .closest('[data-has-cover]')
            ?.getAttribute('data-has-cover'),
    ).toBe('false');
});

test('shows a skeleton cover, not the image fallback, while no group is loaded yet', () => {
    render(
        <MemoryRouter>
            <GroupCoverSection group={null} isLoading />
        </MemoryRouter>,
    );

    expect(screen.queryByText('media.noImage')).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
    expect(document.querySelector('.rt-Skeleton')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'modal.titleEdit' })).toBeNull();
});

test('truncates a long group name to one line and keeps the full name in the DOM', () => {
    const longName = `QA${'a'.repeat(98)}`;

    render(
        <MemoryRouter>
            <GroupCoverSection group={{ ...group, name: longName }} isLoading={false} />
        </MemoryRouter>,
    );

    // jsdom has no layout, so the Radix truncate class stands in for the ellipsis.
    const heading = screen.getByRole('heading', { name: longName });

    expect(heading.textContent).toBe(longName);
    expect(heading.classList.contains('rt-truncate')).toBe(true);
    // The cap and the full-width column are what keep the ellipsis inside the cover.
    expect(heading.classList).toContain(styles.title);
    expect(heading.parentElement?.style.getPropertyValue('--width')).toBe('100%');
});
