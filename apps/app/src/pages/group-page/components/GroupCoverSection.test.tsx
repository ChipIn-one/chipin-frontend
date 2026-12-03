import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, test, vi } from 'vitest';

import type { Group } from 'api/chipin.types';
import type { Group as GroupModel } from 'entities/groups';
import { toTestGroup } from 'test/groupFixtures';

import { GroupCoverSection } from './GroupCoverSection';
import coverCss from './GroupCoverSection.module.css?raw';
import { useGroupCover } from './useGroupCover';

import styles from './GroupCoverSection.module.css';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

const typeCovers = vi.hoisted(() => ({ url: undefined as string | undefined }));

vi.mock('components/group-type-picker', () => ({
    defaultGroupCover: () => typeCovers.url,
}));

beforeEach(() => {
    typeCovers.url = undefined;
});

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
    type: 'OTHER',
    role: 'OWNER',
    status: 'ACTIVE',
    lastUsedCurrency: null,
    recentActivities: { items: [], nextCursor: null },
} satisfies Group;

// The page owns the cover state (shared with its TopBar); the section renders it.
const Cover = ({ group: shown }: { group: GroupModel | null }) => (
    <GroupCoverSection group={shown} cover={useGroupCover(shown)} />
);

const renderCover = (target: Group | null) =>
    render(
        <MemoryRouter>
            <Cover group={target ? toTestGroup(target) : null} />
        </MemoryRouter>,
    );

const root = (container: HTMLElement): HTMLElement | null =>
    container.querySelector<HTMLElement>('[data-tone]');

test('#1015 the cover holds the group heading; back, invite and more are the TopBar controls', () => {
    const { container } = renderCover(group);

    expect(screen.getByRole('heading', { level: 1, name: 'Vietnam' })).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(container.querySelector('svg.lucide-pencil')).toBeNull();
});

test('GRP-018 with a cover: the decorative photo fades in under the scrim; name, description and a plain member count, no badge', () => {
    const { container } = renderCover(group);

    const image = container.querySelector('img');

    expect(image?.getAttribute('src')).toBe(group.coverUrl);
    // Decorative: the name heading is next to it.
    expect(image?.getAttribute('alt')).toBe('');
    expect(image?.getAttribute('data-status')).toBe('loading');
    expect(container.querySelector('.rt-Skeleton')).toBeNull();
    // The scrim and the media-on text (GroupCoverMedia/GroupCoverSection.module.css).
    expect(root(container)?.dataset.tone).toBe('photo');
    expect(container.querySelector('[class*="scrim"]')).not.toBeNull();
    expect(screen.getByText(group.description)).toBeTruthy();
    expect(screen.getByText('dashboard:groupsCard.members')).toBeTruthy();
    expect(container.querySelector('.rt-Badge')).toBeNull();
    expect(screen.queryByText('media.noImage')).toBeNull();

    fireEvent.load(image ?? document.body);
    expect(container.querySelector('img')?.getAttribute('data-status')).toBe('loaded');
});

test('GRP-018 without a cover: the gradient fallback, no scrim, no image and no "No image" text', () => {
    const { container } = renderCover({ ...group, coverUrl: null });

    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByText('media.noImage')).toBeNull();
    expect(container.querySelector('[class*="fallback"]')).not.toBeNull();
    expect(container.querySelector('[class*="scrim"]')).toBeNull();
    expect(root(container)?.dataset.tone).toBe('plain');
    expect(screen.getByRole('heading', { level: 1, name: group.name })).toBeTruthy();
});

test('GRP-018 a cover that fails to load keeps the fallback', () => {
    const { container } = renderCover(group);

    fireEvent.error(container.querySelector('img') ?? document.body);

    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByText('media.noImage')).toBeNull();
    expect(container.querySelector('[class*="fallback"]')).not.toBeNull();
    expect(container.querySelector('[class*="scrim"]')).toBeNull();
    expect(root(container)?.dataset.tone).toBe('plain');
});

test('GRP-017 GRP-018 a skeleton only while the group is unknown, never the image fallback', () => {
    const { container } = renderCover(null);

    expect(screen.queryByText('media.noImage')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.rt-Skeleton')).not.toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
});

test('GRP-018 a long name without spaces is neither truncated nor clamped: the full text wraps', () => {
    const longName = `QA${'a'.repeat(98)}`;

    renderCover({ ...group, name: longName });

    // jsdom has no layout: no Radix truncate, the full name, the wrapping title class.
    const heading = screen.getByRole('heading', { level: 1, name: longName });

    expect(heading.textContent).toBe(longName);
    expect(heading.classList.contains('rt-truncate')).toBe(false);
    expect(heading.classList).toContain(styles.title);
    // jsdom applies no CSS: the title rule wraps inside words and has no clamp or ellipsis.
    const titleRule = /\.title \{([^}]*)\}/.exec(coverCss)?.[1] ?? '';

    expect(titleRule).toContain('overflow-wrap: anywhere');
    expect(titleRule).not.toMatch(/line-clamp|text-overflow|nowrap/);
});

test('GRP-017 GRP-018 from sm the loading skeleton has the members row of the cover card layout', () => {
    const { container } = renderCover(null);

    expect(container.querySelector(`.${styles.skeletonRow}`)).not.toBeNull();
    // Only while loading.
    const loaded = renderCover(group);

    expect(loaded.container.querySelector(`.${styles.skeletonRow}`)).toBeNull();
});

test('GRP-018 without an uploaded cover the type default cover (#1067) is the photo; an uploaded one wins', () => {
    typeCovers.url = '/covers/trip.webp';

    const { container, unmount } = renderCover({ ...group, coverUrl: null });

    expect(container.querySelector('img')?.getAttribute('src')).toBe('/covers/trip.webp');
    expect(root(container)?.dataset.tone).toBe('photo');
    unmount();

    const uploaded = renderCover(group);

    expect(uploaded.container.querySelector('img')?.getAttribute('src')).toBe(group.coverUrl);
});
