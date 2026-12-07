import * as Sentry from '@sentry/react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';

import type { AppEvent } from 'api/activity.types';
import { ACTIVITY_ACTIONS } from 'constants/activity';
import type { OtherActivityEvent } from 'entities/activity';
import { legacyActivityEvent } from 'entities/balance';
import { type SelfUser, usersKeys } from 'entities/users';
import { signInWithSelf } from 'test/selfUser';

import { EventUnknown } from './EventUnknown';

import 'i18n/index';

vi.mock('@sentry/react', () => ({ captureMessage: vi.fn() }));

beforeEach(() => {
    vi.mocked(Sentry.captureMessage).mockClear();
});

const user: SelfUser = {
    id: 'user-1',
    email: 'user@example.com',
    displayName: 'User',
    picture: null,
    role: 'USER',
    subscriptionUntil: null,
    inviteToken: 'invite-token',
    settings: {
        defaultCurrency: 'USD',
        defaultCategory: 'food',
        timeFormat: '12h',
        language: 'en',
        theme: 'system',
        simplifyDebts: true,
        skipCategory: false,
        soloModeByDefault: false,
        saveGroupExpensesToSolo: false,
        sex: 'male',
    },
    createdAt: 1,
    updatedAt: 1,
};

// Old enough to show a date with a clock time (not "x minutes ago").
const event: AppEvent = {
    id: 'activity-id',
    seq: 1,
    domain: 'GROUP',
    action: ACTIVITY_ACTIONS.GROUP_DEACTIVATED,
    actorSnapshot: { displayName: 'Alex', picture: null },
    subjectType: 'GROUP',
    subjectId: 'group-id',
    createdAt: 1_700_000_000,
};

test('the event time follows a change of the user time format', () => {
    const client = signInWithSelf(user);

    render(<EventUnknown event={legacyActivityEvent(event)} />);
    expect(screen.getByText(/AM|PM/)).toBeTruthy();

    act(() => {
        client.setQueryData(usersKeys.self(), {
            ...user,
            settings: { ...user.settings, timeFormat: '24h' },
        });
    });

    return waitFor(() => {
        expect(screen.queryByText(/AM|PM/)).toBeNull();
    });
});

// An action newer than the app, as the mapper gives it: no details.
const futureEvent = (action: string, groupId: string | null): OtherActivityEvent => ({
    id: `activity-${action}`,
    seq: 1,
    domain: 'GROUP',
    action,
    actorUserId: 'user-1',
    actorSnapshot: { displayName: 'Alex', picture: null },
    subjectType: 'group',
    subjectId: 'group-id',
    groupId,
    createdAt: 1_700_000_000,
    metadata: null,
});

const renderFuture = (action: string, groupId: string | null) => {
    signInWithSelf(user);

    return render(<EventUnknown event={futureEvent(action, groupId)} />);
};

test('ACT-041 an unknown action in a group shows a neutral sentence, never the raw type', () => {
    renderFuture('GROUP_ARCHIVED', 'group-id');

    expect(screen.getByText('Something changed in this group')).toBeTruthy();
    expect(screen.queryByText(/GROUP_ARCHIVED/)).toBeNull();
    expect(screen.queryByText('Unhandled event type')).toBeNull();
});

test('ACT-041 an unknown action outside a group shows a neutral sentence', () => {
    renderFuture('GROUP_SPLIT', null);

    expect(screen.getByText('Something changed')).toBeTruthy();
    expect(screen.queryByText(/GROUP_SPLIT/)).toBeNull();
});

test('ACT-041 reports an unknown type to Sentry once per session, with no personal data', () => {
    const { unmount } = renderFuture('GROUP_MERGED', 'group-id');

    unmount();
    renderFuture('GROUP_MERGED', 'group-id');

    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
    expect(Sentry.captureMessage).toHaveBeenCalledWith('activity.unknown_type', {
        level: 'warning',
        tags: { 'activity.domain': 'GROUP', 'activity.action': 'GROUP_MERGED' },
    });
    const reported = JSON.stringify(vi.mocked(Sentry.captureMessage).mock.calls);

    for (const personal of ['Alex', 'group-id', 'activity-GROUP_MERGED', 'user-1']) {
        expect(reported).not.toContain(personal);
    }
});

test('ACT-041 a known action without details (an old event) shows the fallback and is not reported', () => {
    signInWithSelf(user);

    render(<EventUnknown event={legacyActivityEvent({ ...event, groupId: 'group-id' })} />);

    expect(screen.getByText('Something changed in this group')).toBeTruthy();
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
});
