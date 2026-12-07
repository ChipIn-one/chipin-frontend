import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { expect, test, vi } from 'vitest';

import type { AppEvent } from 'api/activity.types';
import { ACTIVITY_ACTIONS } from 'constants/activity';
import { type Money, moneyInputText } from 'shared/money';
import { domainSettlementEvent } from 'test/activityFixtures';

import { EventSettlement } from './EventSettlement';

import participantStyles from './components/settlement-participants/SettlementParticipants.module.css';
import styles from './EventSettlement.module.css';

vi.mock('basics', importOriginal =>
    importOriginal<typeof import('basics')>().then(basics => ({
        ...basics,
        Amount: ({
            tokenCode,
            type,
            value,
            money,
        }: {
            tokenCode?: string;
            type?: string;
            value?: number;
            money?: Money;
        }) => (
            <span data-testid="settlement-full-amount" data-type={type}>
                {money ? moneyInputText(money) : value} {tokenCode}
            </span>
        ),
        RelativeTime: () => <time data-testid="relative-time" />,
    })),
);

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, options?: { payer?: string }) => {
            if (key === 'event.paidAmount') {
                return `${options?.payer} paid`;
            }

            if (key === 'event.you') {
                return 'You';
            }

            return key;
        },
    }),
}));

vi.mock('hooks/useSelfUser', () => ({
    useSelfUser: () => ({ id: 'current-user' }),
}));

type SettlementAction =
    | typeof ACTIVITY_ACTIONS.SETTLEMENT_CREATED
    | typeof ACTIVITY_ACTIONS.SETTLEMENT_UPDATED
    | typeof ACTIVITY_ACTIONS.SETTLEMENT_REVERSED;

const createSettlementEvent = ({
    groupId,
    groupName,
    action = ACTIVITY_ACTIONS.SETTLEMENT_CREATED,
}: {
    groupId: string | null;
    groupName: string | null;
    action?: SettlementAction;
}): Extract<AppEvent, { action: SettlementAction }> => ({
    id: 'activity-1',
    seq: 1,
    domain: 'LEDGER',
    action,
    actorUserId: 'to-user',
    actorSnapshot: {
        displayName: 'Huek',
        picture: 'actor-picture',
    },
    subjectType: 'settlement',
    subjectId: 'settlement-1',
    groupId,
    metadata: {
        type: 'settlement',
        entryId: 'settlement-1',
        groupId,
        groupName,
        amount: 30,
        currency: 'USD',
        actorUserId: 'to-user',
        payerId: 'from-user',
        fromDisplayName: 'Ilya Govor',
        toDisplayName: 'Huek',
    },
    createdAt: 1_785_328_628,
    parentActivityId: null,
});

test('shows participants and group scope', () => {
    render(
        <EventSettlement
            event={domainSettlementEvent(
                createSettlementEvent({
                    groupId: 'group-1',
                    groupName: 'Vietnam',
                }),
            )}
        />,
    );

    expect(screen.getByText('Ilya Govor')).toBeTruthy();
    expect(screen.getByText('event.paidTo')).toBeTruthy();
    expect(screen.getByText('Huek')).toBeTruthy();
    expect(screen.getByText('Ilya Govor paid')).toBeTruthy();
    expect(screen.getByText('30 USD')).toBeTruthy();
    expect(screen.getByText('Vietnam')).toBeTruthy();
    expect(screen.queryByTestId('relative-time')).toBeNull();
    expect(screen.getByTestId('settlement-full-amount').dataset.type).toBe('summary');
});

test('uses You when the current user paid the settlement', () => {
    const event = createSettlementEvent({
        groupId: 'group-1',
        groupName: 'Vietnam',
    });
    event.metadata.payerId = 'current-user';

    render(<EventSettlement event={domainSettlementEvent(event)} />);

    expect(screen.getByText('You paid')).toBeTruthy();
    expect(screen.getAllByTestId('settlement-full-amount')).toHaveLength(1);
});

test('shows between friends for a direct settlement', () => {
    render(
        <EventSettlement
            event={domainSettlementEvent(
                createSettlementEvent({
                    groupId: null,
                    groupName: null,
                }),
            )}
        />,
    );

    expect(screen.getByText('event.betweenFriends')).toBeTruthy();
});

test('strikes reversed settlement values and shows deletion context', () => {
    render(
        <EventSettlement
            event={domainSettlementEvent(
                createSettlementEvent({
                    groupId: null,
                    groupName: null,
                    action: ACTIVITY_ACTIONS.SETTLEMENT_REVERSED,
                }),
            )}
        />,
    );

    // The line-through itself lives in the CSS Modules (jsdom applies none).
    expect(screen.getByText('Ilya Govor').className).toContain(participantStyles.reversed);
    expect(screen.getByText('event.paidTo').className).toContain(participantStyles.reversed);
    expect(screen.getByText('Huek').className).toContain(participantStyles.reversed);
    expect(screen.getByTestId('settlement-full-amount').parentElement?.className).toContain(
        styles.reversed,
    );
    expect(screen.getByText('event.settlementReversedDescription')).toBeTruthy();
});

test('ACT-040 shows an updated settlement like a created one, with who edited it', () => {
    render(
        <EventSettlement
            event={domainSettlementEvent(
                createSettlementEvent({
                    groupId: 'group-1',
                    groupName: 'Vietnam',
                    action: ACTIVITY_ACTIONS.SETTLEMENT_UPDATED,
                }),
            )}
        />,
    );

    expect(screen.getByText('Ilya Govor').className).not.toContain(participantStyles.reversed);
    expect(screen.getByText('Ilya Govor paid')).toBeTruthy();
    expect(screen.getByText('30 USD')).toBeTruthy();
    expect(screen.getByText('Vietnam')).toBeTruthy();
    expect(screen.getByText('event.settlementUpdatedDescription')).toBeTruthy();
    expect(screen.queryByText('event.settlementReversedDescription')).toBeNull();
});

test("hides the group badge on the settlement's own group page", () => {
    const element = (
        <EventSettlement
            event={domainSettlementEvent(
                createSettlementEvent({ groupId: 'group-1', groupName: 'Vietnam' }),
            )}
        />
    );
    const { unmount } = render(
        <MemoryRouter initialEntries={['/group/group-1']}>
            <Routes>
                <Route path="/group/:groupId" element={element} />
            </Routes>
        </MemoryRouter>,
    );

    expect(screen.queryByText('Vietnam')).toBeNull();
    unmount();

    render(
        <MemoryRouter initialEntries={['/group/group-2']}>
            <Routes>
                <Route path="/group/:groupId" element={element} />
            </Routes>
        </MemoryRouter>,
    );

    expect(screen.getByText('Vietnam')).toBeTruthy();
});

test('#1012 the whole card is one link to the activity page when it gets `to`', () => {
    const event = domainSettlementEvent(
        createSettlementEvent({ groupId: 'group-1', groupName: 'Vietnam' }),
    );
    const { unmount } = render(
        <MemoryRouter>
            <EventSettlement event={event} to="/activity/activity-1" />
        </MemoryRouter>,
    );

    const links = screen.getAllByRole('link');

    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute('href')).toBe('/activity/activity-1');
    expect(links[0]?.textContent).toContain('Ilya Govor');

    unmount();
    render(
        <MemoryRouter>
            <EventSettlement event={event} />
        </MemoryRouter>,
    );

    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Ilya Govor')).toBeTruthy();
});
