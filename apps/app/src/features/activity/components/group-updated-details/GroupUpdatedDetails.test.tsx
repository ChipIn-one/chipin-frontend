import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, test, vi } from 'vitest';

import type { GroupActivityEvent, GroupFieldChange } from 'entities/activity';

import { GroupUpdatedDetails } from './GroupUpdatedDetails';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string) => key,
        i18n: { language: 'en-GB', resolvedLanguage: 'en-GB' },
    }),
}));

vi.mock('hooks/useSelfUser', () => ({
    useUserSetting: () => true,
}));

// The user's groups list (`useGroupsList`): `group-id` is listed unless a test says otherwise.
const groupsList = vi.hoisted(() => ({
    current: { groups: [{ id: 'group-id' }] as { id: string }[] | undefined, hasMore: false },
}));

vi.mock('hooks/useGroupsList', () => ({
    useGroupsList: () => groupsList.current,
}));

beforeEach(() => {
    groupsList.current = { groups: [{ id: 'group-id' }], hasMore: false };
});

vi.mock('basics/avatar', () => ({
    Avatar: ({ 'data-testid': testId }: { 'data-testid'?: string }) => (
        <span data-testid={testId} />
    ),
}));

const event = (changes?: readonly GroupFieldChange[]): GroupActivityEvent => ({
    id: 'group-updated-id',
    seq: 900,
    domain: 'GROUP',
    action: 'GROUP_UPDATED',
    actorUserId: 'actor-id',
    actorSnapshot: { displayName: 'Maria', picture: null },
    subjectType: 'group',
    subjectId: 'group-id',
    groupId: 'group-id',
    createdAt: new Date(2026, 11, 8, 9, 12).getTime() / 1000,
    parentActivityId: null,
    metadata: {
        type: 'group',
        groupId: 'group-id',
        groupName: 'Lisbon & Porto 2027',
        ...(changes && { changes }),
    },
});

const renderDetails = (changes?: readonly GroupFieldChange[]) =>
    render(
        <MemoryRouter>
            <GroupUpdatedDetails event={event(changes)} />
        </MemoryRouter>,
    );

const items = () => within(screen.getByRole('list')).getAllByRole('listitem');

const item = (index: number): HTMLElement => {
    const found = items()[index];

    if (!found) {
        throw new Error(`no change item ${index}`);
    }
    return found;
};

test('ACT-042 shows who updated the group, the full date and time, and Open group', () => {
    renderDetails([{ field: 'name', oldValue: 'Lisbon 2027', newValue: 'Lisbon & Porto 2027' }]);

    expect(screen.getByText('Maria')).toBeTruthy();
    expect(screen.getByText('activity:event.groupUpdatedMiddleText')).toBeTruthy();
    expect(screen.getAllByText('Lisbon & Porto 2027').length).toBeGreaterThan(0);
    expect(screen.getByText('8 December 2026 at 09:12')).toBeTruthy();
    expect(
        screen.getByRole('link', { name: 'activity:event.openGroup' }).getAttribute('href'),
    ).toBe('/group/group-id');
    expect(document.activeElement).toBe(document.body);
});

test('ACT-042 a text change lists the field name with its full Was and Now values', () => {
    const description = 'Flights, two flats, food and the train to Porto on Saturday';

    renderDetails([{ field: 'description', oldValue: 'Flights', newValue: description }]);

    expect(screen.getByRole('list', { name: 'activity:event.groupChange.listLabel' })).toBeTruthy();
    expect(within(item(0)).getByText('activity:event.groupChange.description')).toBeTruthy();
    expect(within(item(0)).getByText('activity:event.groupChange.was')).toBeTruthy();
    expect(within(item(0)).getByText('Flights')).toBeTruthy();
    expect(within(item(0)).getByText('activity:event.groupChange.now')).toBeTruthy();
    expect(within(item(0)).getByText(description)).toBeTruthy();
});

test('ACT-042 an empty value is a dash, read as "empty"', () => {
    renderDetails([{ field: 'description', oldValue: null, newValue: 'Text' }]);

    const dash = within(item(0)).getByText('activity:event.groupChange.emptyMark');

    expect(dash.getAttribute('aria-hidden')).toBe('true');
    expect(within(item(0)).getByText('activity:event.groupChange.empty')).toBeTruthy();
});

test('ACT-042 a name and an emoji change show their values', () => {
    renderDetails([
        { field: 'name', oldValue: 'Lisbon trip', newValue: 'Lisbon 2027' },
        { field: 'emoji', oldValue: 'train', newValue: 'plane' },
    ]);

    expect(within(item(0)).getByText('activity:event.groupChange.name')).toBeTruthy();
    expect(within(item(0)).getByText('Lisbon trip')).toBeTruthy();
    expect(within(item(0)).getByText('Lisbon 2027')).toBeTruthy();
    expect(within(item(1)).getByText('activity:event.groupChange.emoji')).toBeTruthy();
    expect(within(item(1)).getByText('train')).toBeTruthy();
    expect(within(item(1)).getByText('plane')).toBeTruthy();
});

test('ACT-042 simplify debts reads Off and On under the group settings label', () => {
    renderDetails([{ field: 'simplifyDebts', oldValue: false, newValue: true }]);

    expect(within(item(0)).getByText('group:page.settings.simplifyDebtsTitle')).toBeTruthy();
    expect(within(item(0)).getByText('activity:event.groupChange.off')).toBeTruthy();
    expect(within(item(0)).getByText('activity:event.groupChange.on')).toBeTruthy();
});

test.each([
    ['added', 'activity:event.groupChange.coverAdded'],
    ['changed', 'activity:event.groupChange.coverChanged'],
] as const)(
    'ACT-042 a cover %s shows the new cover thumbnail and the word (#1290)',
    (change, text) => {
        renderDetails([{ field: 'cover', change, newUrl: 'https://cdn.test/new.jpg' }]);

        expect(within(item(0)).getByText('group:modal.cover.label')).toBeTruthy();
        expect(within(item(0)).getByText(text)).toBeTruthy();
        const thumb = within(item(0)).getByRole('img', {
            name: 'activity:event.groupChange.newCover',
        });
        expect(thumb.getAttribute('src')).toBe('https://cdn.test/new.jpg');
        expect(within(item(0)).queryByText('activity:event.groupChange.was')).toBeNull();
    },
);

test('ACT-042 a removed cover is text only, no picture', () => {
    renderDetails([{ field: 'cover', change: 'removed' }]);

    expect(within(item(0)).getByText('activity:event.groupChange.coverRemoved')).toBeTruthy();
    expect(within(item(0)).queryByRole('img')).toBeNull();
});

test('ACT-042 a new cover that fails to load leaves only the word (#1290)', () => {
    renderDetails([{ field: 'cover', change: 'added', newUrl: 'https://cdn.test/gone.jpg' }]);

    fireEvent.error(within(item(0)).getByRole('img'));

    expect(within(item(0)).queryByRole('img')).toBeNull();
    expect(within(item(0)).getByText('activity:event.groupChange.coverAdded')).toBeTruthy();
});

test('ACT-042 the actor is a badge on the event icon, not an inline avatar (#1290)', () => {
    renderDetails([{ field: 'name', oldValue: 'A', newValue: 'B' }]);

    const icon = document.querySelector('[data-event-icon]');

    expect(icon?.querySelector('[data-testid="activity-actor-avatar"]')).toBeTruthy();
    expect(screen.queryByTestId('activity-inline-actor-avatar')).toBeNull();
});

test('ACT-042 an event without an actor id shows no badge and keeps the name in the sentence (#1290)', () => {
    render(
        <MemoryRouter>
            <GroupUpdatedDetails
                event={{
                    ...event([{ field: 'name', oldValue: 'A', newValue: 'B' }]),
                    actorUserId: null,
                }}
            />
        </MemoryRouter>,
    );

    expect(screen.queryByTestId('activity-actor-avatar')).toBeNull();
    expect(screen.queryByTestId('activity-inline-actor-avatar')).toBeNull();
    expect(screen.getByText('Maria')).toBeTruthy();
});

test('ACT-042 the items keep the order of the changes', () => {
    renderDetails([
        { field: 'name', oldValue: 'A', newValue: 'B' },
        { field: 'description', oldValue: null, newValue: 'Text' },
        { field: 'cover', change: 'added', newUrl: 'https://cdn.test/a.jpg' },
        { field: 'simplifyDebts', oldValue: false, newValue: true },
    ]);

    expect(items().map(item => item.firstElementChild?.textContent)).toEqual([
        'activity:event.groupChange.name',
        'activity:event.groupChange.description',
        'group:modal.cover.label',
        'group:page.settings.simplifyDebtsTitle',
    ]);
});

test('ACT-007 an event without changes shows no change list', () => {
    renderDetails();

    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.getByRole('link', { name: 'activity:event.openGroup' })).toBeTruthy();
});

test('ACT-042 a deleted group (not in the whole groups list) has no Open group', () => {
    groupsList.current = { groups: [{ id: 'other-group-id' }], hasMore: false };
    renderDetails([{ field: 'name', oldValue: 'Lisbon 2027', newValue: 'Lisbon & Porto 2027' }]);

    expect(screen.queryByRole('link', { name: 'activity:event.openGroup' })).toBeNull();
    expect(screen.getByText('Maria')).toBeTruthy();
});

test.each([
    ['the list is not loaded yet', { groups: undefined, hasMore: false }],
    ['more pages of the list exist', { groups: [{ id: 'other-group-id' }], hasMore: true }],
])('ACT-042 Open group stays when %s', (_, list) => {
    groupsList.current = list;
    renderDetails([{ field: 'name', oldValue: 'Lisbon 2027', newValue: 'Lisbon & Porto 2027' }]);

    expect(screen.getByRole('link', { name: 'activity:event.openGroup' })).toBeTruthy();
});
