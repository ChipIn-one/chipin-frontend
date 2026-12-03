// #1060: the default cover per group type: the band role at once, the lazy art over it, OTHER for
// a missing or unknown type, decorative.
import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import type { GroupType } from 'entities/groups';
import { GROUP_TYPES } from 'entities/groups';

import { DEFAULT_GROUP_COVERS, DefaultGroupCover } from './DefaultGroupCover';

const art = (name: string) => ({
    default: (props: Record<string, unknown>) => <svg data-testid={`cover-${name}`} {...props} />,
});

vi.mock('@chipin/tokens/assets/illustrations/cover-trip.svg?react', () => art('trip'));
vi.mock('@chipin/tokens/assets/illustrations/cover-flatmates.svg?react', () => art('flatmates'));
vi.mock('@chipin/tokens/assets/illustrations/cover-couple.svg?react', () => art('couple'));
vi.mock('@chipin/tokens/assets/illustrations/cover-event.svg?react', () => art('event'));
vi.mock('@chipin/tokens/assets/illustrations/cover-teams.svg?react', () => art('teams'));
vi.mock('@chipin/tokens/assets/illustrations/cover-other.svg?react', () => art('other'));

const BANDS: Readonly<Record<GroupType, string>> = {
    TRIP: '--cp-avatar-blue-surface',
    FLATMATES: '--cp-avatar-amber-surface',
    COUPLE: '--cp-avatar-violet-surface',
    EVENT: '--cp-avatar-teal-surface',
    TEAMS: '--cp-accent-surface-strong',
    OTHER: '--cp-fill-secondary',
};

const band = (container: HTMLElement): HTMLElement | null =>
    container.querySelector<HTMLElement>('[data-cover-type]');

test.each(GROUP_TYPES.map(type => [type, BANDS[type]] as const))(
    'GRP-019 %s: the band role paints at once, the decorative art loads over it',
    async (type, role) => {
        const { container } = render(<DefaultGroupCover type={type} />);

        expect(DEFAULT_GROUP_COVERS[type].band).toBe(role);
        expect(band(container)?.dataset.coverType).toBe(type);
        expect(band(container)?.style.getPropertyValue('--_band')).toBe(`var(${role})`);
        expect(band(container)?.getAttribute('aria-hidden')).toBe('true');

        const svg = await screen.findByTestId(`cover-${type.toLowerCase()}`);

        expect(svg.getAttribute('aria-hidden')).toBe('true');
        expect(svg.getAttribute('focusable')).toBe('false');
        expect(svg.getAttribute('preserveAspectRatio')).toBe('xMidYMin meet');
    },
);

test('GRP-019 a missing or unknown type renders the OTHER cover', async () => {
    const missing = render(<DefaultGroupCover />);

    expect(band(missing.container)?.dataset.coverType).toBe('OTHER');
    expect(await screen.findByTestId('cover-other')).toBeTruthy();
    missing.unmount();

    // A newer server type this app does not know yet.
    const unknown = render(<DefaultGroupCover type="PICNIC" />);

    expect(band(unknown.container)?.dataset.coverType).toBe('OTHER');
    expect(band(unknown.container)?.style.getPropertyValue('--_band')).toBe(
        'var(--cp-fill-secondary)',
    );
});
