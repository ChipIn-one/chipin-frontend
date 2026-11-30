import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, test, vi } from 'vitest';

import type { AppEvent } from 'api/activity.types';

import { FullActivityFeedContext } from './ActivityFeedContext';
import { EventActorInlineAvatar, EventIcon } from './EventIcon';

import styles from './EventIcon.module.css';

vi.mock('basics/avatar', () => ({
    Avatar: ({
        className,
        name,
        src,
        seed,
        size,
        decorative,
        alt,
        'data-testid': testId,
    }: {
        className?: string;
        name?: string;
        src?: string | null;
        seed?: string;
        size?: number;
        decorative?: boolean;
        alt?: string;
        'data-testid'?: string;
    }) => (
        // The `Avatar` contract: a named image by default, hidden when decorative.
        <span
            className={className}
            data-picture={src ?? ''}
            data-seed={seed}
            data-size={size}
            data-testid={testId}
            role={decorative ? undefined : 'img'}
            aria-hidden={decorative || undefined}
            aria-label={decorative ? undefined : (alt ?? name)}
        >
            {name?.slice(0, 2).toUpperCase()}
        </span>
    ),
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, params?: { actor?: string }) =>
            key === 'event.actorAvatarLabel' ? `Performed by ${params?.actor}` : key,
    }),
}));

type EventForIcon = Pick<AppEvent, 'actorSnapshot' | 'actorUserId'>;

const eventWithActor: EventForIcon = {
    actorUserId: 'actor-1',
    actorSnapshot: {
        displayName: 'Misha',
        picture: 'https://example.com/avatar.jpg',
    },
};

const renderIcon = (
    event: EventForIcon,
    isFullActivityFeed = true,
    isActorInText = false,
): void => {
    const eventIcon: ReactNode = <span data-testid="event-icon" />;

    render(
        <FullActivityFeedContext.Provider value={isFullActivityFeed}>
            <EventIcon event={event} isActorInText={isActorInText}>
                {eventIcon}
            </EventIcon>
        </FullActivityFeedContext.Provider>,
    );
};

test('shows the actor image badge in the full activity feed', () => {
    renderIcon(eventWithActor);

    expect(screen.getByTestId('event-icon')).toBeTruthy();
    expect(screen.getByTestId('activity-actor-avatar').dataset.picture).toBe(
        'https://example.com/avatar.jpg',
    );
});

test('uses the standard actor fallback when the actor has no image', () => {
    renderIcon({
        ...eventWithActor,
        actorSnapshot: {
            displayName: 'Misha',
            picture: null,
        },
    });

    expect(screen.getByTestId('activity-actor-avatar').textContent).toBe('MI');
});

test('does not render an actor badge for a system or no-actor event', () => {
    renderIcon({
        ...eventWithActor,
        actorUserId: null,
        actorSnapshot: {
            displayName: 'System',
            picture: null,
        },
    });

    expect(screen.queryByTestId('activity-actor-avatar')).toBeNull();
});

test('does not render the actor badge for compact activity consumers', () => {
    renderIcon(eventWithActor, false);

    expect(screen.queryByTestId('activity-actor-avatar')).toBeNull();
});

test('renders the actor badge at 24px with reduced icon overlap', () => {
    renderIcon(eventWithActor);

    // The -7px offsets live in EventIcon.module.css (jsdom applies no CSS Modules).
    const actorAvatar = screen.getByTestId('activity-actor-avatar');

    expect(actorAvatar.dataset.size).toBe('24');
    expect(actorAvatar.className).toContain(styles.actorAvatar);
    expect(actorAvatar.parentElement?.className).toContain(styles.root);
});

test('exposes actor identity when event text does not identify the actor', () => {
    renderIcon(eventWithActor);

    expect(screen.getByRole('img', { name: 'Performed by Misha' })).toBeTruthy();
});

test('hides redundant actor identity only when the renderer marks it as visible', () => {
    renderIcon(eventWithActor, true, true);

    const actorAvatar = screen.getByTestId('activity-actor-avatar');

    expect(actorAvatar.getAttribute('aria-hidden')).toBe('true');
    expect(screen.queryByRole('img', { name: 'Performed by Misha' })).toBeNull();
});

test('hides the existing inline actor avatar in the full activity feed', () => {
    render(
        <FullActivityFeedContext.Provider value>
            <EventActorInlineAvatar event={eventWithActor} />
        </FullActivityFeedContext.Provider>,
    );

    expect(screen.queryByTestId('activity-inline-actor-avatar')).toBeNull();
});

test('keeps the existing inline actor avatar in compact activity consumers', () => {
    render(<EventActorInlineAvatar event={eventWithActor} />);

    expect(screen.getByTestId('activity-inline-actor-avatar').textContent).toBe('MI');
});

test('names the inline actor avatar when the event text does not identify the actor', () => {
    render(<EventActorInlineAvatar event={eventWithActor} />);

    expect(screen.getByRole('img', { name: 'Performed by Misha' })).toBeTruthy();
});

test('hides the inline actor avatar when the event text names the actor', () => {
    render(<EventActorInlineAvatar event={eventWithActor} isActorInText />);

    const inlineAvatar = screen.getByTestId('activity-inline-actor-avatar');

    expect(inlineAvatar.getAttribute('aria-hidden')).toBe('true');
    expect(screen.queryByRole('img')).toBeNull();
});

test('seeds the inline actor avatar by the actor id, as the feed badge and other screens do', () => {
    render(<EventActorInlineAvatar event={eventWithActor} />);

    expect(screen.getByTestId('activity-inline-actor-avatar').dataset.seed).toBe('actor-1');
});

test('the inline actor avatar of a no-actor event falls back to the name seed', () => {
    render(<EventActorInlineAvatar event={{ ...eventWithActor, actorUserId: null }} />);

    expect(screen.getByTestId('activity-inline-actor-avatar').dataset.seed).toBeUndefined();
});
