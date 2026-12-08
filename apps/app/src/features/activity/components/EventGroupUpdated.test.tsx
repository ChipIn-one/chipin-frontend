import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { expect, test, vi } from 'vitest';

import type { GroupActivityEvent } from 'entities/activity';

import { EventGroupUpdated, isGroupUpdatedLinkState } from './EventGroupUpdated';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('basics/avatar', () => ({
    Avatar: () => <span />,
}));

const event: GroupActivityEvent = {
    id: 'group-updated-id',
    seq: 900,
    domain: 'GROUP',
    action: 'GROUP_UPDATED',
    actorUserId: 'actor-id',
    actorSnapshot: { displayName: 'Maria', picture: null },
    subjectType: 'group',
    subjectId: 'group-id',
    groupId: 'group-id',
    createdAt: 1_700_000_000,
    parentActivityId: null,
    metadata: {
        type: 'group',
        groupId: 'group-id',
        groupName: 'Lisbon 2027',
        changes: [{ field: 'name', oldValue: 'Lisbon trip', newValue: 'Lisbon 2027' }],
    },
};

test('ACT-042 the linked row is one link named by its sentence, with a hidden chevron and no time', () => {
    const { container } = render(
        <MemoryRouter>
            <EventGroupUpdated event={event} to="/activity/group-updated-id" />
        </MemoryRouter>,
    );

    const link = screen.getByRole('link', {
        name: 'Maria event.groupUpdatedMiddleText Lisbon 2027',
    });

    expect(link.getAttribute('href')).toBe('/activity/group-updated-id');
    expect(container.querySelector('[data-chevron]')?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('time')).toBeNull();
    // The change values stay on the event screen, not in the row.
    expect(screen.queryByText('Lisbon trip')).toBeNull();
});

test('ACT-042 without a link the row is plain: no link, no chevron, no time', () => {
    const { container } = render(<EventGroupUpdated event={event} />);

    expect(screen.queryByRole('link')).toBeNull();
    expect(container.querySelector('[data-chevron]')).toBeNull();
    expect(screen.getByText('Maria')).toBeTruthy();
    expect(screen.getByText('event.groupUpdatedMiddleText')).toBeTruthy();
    expect(screen.getByText('Lisbon 2027')).toBeTruthy();
});

const OpenedScreen = () => (
    <output aria-label="Opened as a group update">
        {String(isGroupUpdatedLinkState(useLocation().state))}
    </output>
);

test('ACT-042 the row link tells the event screen it opens a group update before it loads', async () => {
    render(
        <MemoryRouter initialEntries={['/activity']}>
            <Routes>
                <Route
                    path="/activity"
                    element={<EventGroupUpdated event={event} to="/activity/group-updated-id" />}
                />
                <Route path="/activity/:id" element={<OpenedScreen />} />
            </Routes>
        </MemoryRouter>,
    );

    await userEvent.click(screen.getByRole('link'));

    expect(screen.getByRole('status', { name: 'Opened as a group update' }).textContent).toBe(
        'true',
    );
    expect(isGroupUpdatedLinkState(undefined)).toBe(false);
    expect(isGroupUpdatedLinkState({ activityAction: 'EXPENSE_CREATED' })).toBe(false);
});
