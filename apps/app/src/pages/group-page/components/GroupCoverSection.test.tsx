import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, test, vi } from 'vitest';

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

// GRP-019: the default cover's band (DefaultGroupCover), its type in `data-cover-type`.
const defaultCover = (container: HTMLElement): HTMLElement | null =>
    container.querySelector<HTMLElement>('[data-cover-type]');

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
    // GRP-019: an uploaded cover wins, no default cover art.
    expect(defaultCover(container)).toBeNull();

    fireEvent.load(image ?? document.body);
    expect(container.querySelector('img')?.getAttribute('data-status')).toBe('loaded');
});

test('GRP-018 without a cover: the default cover, no scrim, no image and no "No image" text', () => {
    const { container } = renderCover({ ...group, coverUrl: null });

    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByText('media.noImage')).toBeNull();
    expect(defaultCover(container)?.dataset.coverType).toBe('OTHER');
    expect(container.querySelector('[class*="scrim"]')).toBeNull();
    expect(root(container)?.dataset.tone).toBe('plain');
    expect(screen.getByRole('heading', { level: 1, name: group.name })).toBeTruthy();
});

test('GRP-018 a cover that fails to load shows the type default cover instead', () => {
    const { container } = renderCover({ ...group, type: 'TRIP' });

    fireEvent.error(container.querySelector('img') ?? document.body);

    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByText('media.noImage')).toBeNull();
    expect(defaultCover(container)?.dataset.coverType).toBe('TRIP');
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

test('GRP-019 without an uploaded cover the phone header shows the Trip default cover art, plain, no scrim', async () => {
    const { container } = renderCover({ ...group, coverUrl: null, type: 'TRIP' });

    expect(root(container)?.dataset.tone).toBe('plain');
    expect(container.querySelector('[class*="scrim"]')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    // The band paints at once; the decorative art (a lazy chunk) loads over it.
    const band = defaultCover(container);

    expect(band?.dataset.coverType).toBe('TRIP');
    expect(band?.style.getPropertyValue('--_band')).toBe('var(--cp-avatar-blue-surface)');
    await waitFor(() => expect(band?.querySelector('svg[aria-hidden="true"]')).not.toBeNull());
});

test('GRP-019 an empty cover url and no type: the OTHER default cover', () => {
    const { type: _type, ...untyped } = group;
    const { container } = renderCover({ ...untyped, coverUrl: '' });

    expect(root(container)?.dataset.tone).toBe('plain');
    expect(defaultCover(container)?.dataset.coverType).toBe('OTHER');
});

test('GRP-019 the loading skeleton shows no default cover', () => {
    const { container } = renderCover(null);

    expect(defaultCover(container)).toBeNull();
});

test('GRP-019 over the default cover the text starts under the art, so a long name grows the header', () => {
    const { container } = renderCover({ ...group, coverUrl: null, type: 'TRIP' });

    expect(root(container)?.dataset.tone).toBe('plain');
    // jsdom applies no CSS: the plain-tone rule pads the text past the safe area and the art box.
    const plainRule = /\.root\[data-tone='plain'\] \.content \{([^}]*)\}/.exec(coverCss)?.[1] ?? '';

    expect(plainRule).toContain('env(safe-area-inset-top)');
    expect(plainRule).toContain('min(25%, 120px)');
    expect(plainRule).toContain('var(--cp-bar-height)');
});
