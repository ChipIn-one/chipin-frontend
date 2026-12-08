import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, test, vi } from 'vitest';

import type { GroupActivityEvent } from 'entities/activity';

import { EventGroupUpdated } from './EventGroupUpdated';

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
