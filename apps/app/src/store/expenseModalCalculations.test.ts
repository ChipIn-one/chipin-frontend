import { beforeEach, expect, test } from 'vitest';

import { EXPENSE_SPLIT_MODES } from 'constants/chipin';

import {
    selectExpensePayload,
    selectExpenseSubmitFeedback,
    selectSplitSummary,
    selectUserAmount,
} from './expenseModalSelectors';
import { type ExpenseParticipant, useExpenseModalStore } from './expenseModalStore';

const user = {
    id: 'user-1',
    displayName: 'You',
    picture: null,
} satisfies ExpenseParticipant;

const friend = {
    id: 'user-2',
    displayName: 'Friend',
    picture: null,
} satisfies ExpenseParticipant;

const thirdUser = {
    id: 'user-3',
    displayName: 'Third',
    picture: null,
} satisfies ExpenseParticipant;

const initializeGroup = (users = [friend, user]) => {
    useExpenseModalStore.getState().initialize({
        context: 'group',
        currentUser: user,
        defaultCurrency: 'USD',
        defaultCategory: 'food',
        skipCategory: false,
        groups: [{ id: 'group-1', members: users }],
        knownFriends: [],
        defaultGroupId: 'group-1',
    });
    useExpenseModalStore.getState().setDescription('Dinner');
    useExpenseModalStore.getState().setAmount('100');
};

beforeEach(() => {
    useExpenseModalStore.getState().reset();
});

test('puts the current user first and distributes percent defaults evenly', () => {
    initializeGroup([friend, thirdUser, user]);

    const state = useExpenseModalStore.getState();

    expect(state.percentShares).toEqual({
        [user.id]: '34',
        [friend.id]: '33',
        [thirdUser.id]: '33',
    });
});

test('calculates equal, percent, amount, and shares splits', () => {
    initializeGroup();

    expect(selectSplitSummary(useExpenseModalStore.getState())).toMatchObject({
        assignedAmount: 100,
        yourShareAmount: 50,
    });

    useExpenseModalStore.getState().setSplitMode(EXPENSE_SPLIT_MODES.PERCENT);
    useExpenseModalStore.getState().setSplitValue(user.id, '60');
    useExpenseModalStore.getState().setSplitValue(friend.id, '40');

    expect(selectSplitSummary(useExpenseModalStore.getState())).toMatchObject({
        assignedAmount: 100,
        yourShareAmount: 60,
    });

    useExpenseModalStore.getState().setSplitMode(EXPENSE_SPLIT_MODES.AMOUNTS);
    useExpenseModalStore.getState().setSplitValue(user.id, '25');
    useExpenseModalStore.getState().setSplitValue(friend.id, '75');

    expect(selectSplitSummary(useExpenseModalStore.getState())).toMatchObject({
        assignedAmount: 100,
        yourShareAmount: 25,
    });

    useExpenseModalStore.getState().setSplitMode(EXPENSE_SPLIT_MODES.SHARES);
    useExpenseModalStore.getState().setSplitValue(user.id, '1');
    useExpenseModalStore.getState().setSplitValue(friend.id, '3');

    expect(selectSplitSummary(useExpenseModalStore.getState())).toMatchObject({
        assignedAmount: 100,
        yourShareAmount: 25,
    });
});

test('#1012 the split summary gives the remainder, the percent totals and the share count', () => {
    initializeGroup();
    const store = useExpenseModalStore.getState();

    store.setSplitMode(EXPENSE_SPLIT_MODES.AMOUNTS);
    store.setSplitValue(user.id, '30.25');
    store.setSplitValue(friend.id, '60');
    expect(selectSplitSummary(useExpenseModalStore.getState())).toMatchObject({
        assignedAmount: 90.25,
        totalAmount: 100,
        remainderAmount: 9.75,
        status: 'under',
    });

    store.setSplitValue(friend.id, '80');
    expect(selectSplitSummary(useExpenseModalStore.getState())).toMatchObject({
        remainderAmount: 10.25,
        status: 'over',
    });

    store.setSplitMode(EXPENSE_SPLIT_MODES.PERCENT);
    store.setSplitValue(user.id, '60');
    store.setSplitValue(friend.id, '45');
    expect(selectSplitSummary(useExpenseModalStore.getState())).toMatchObject({
        percentStatus: 'over',
        percentCurrent: 105,
        percentDifference: 5,
    });

    store.setSplitValue(friend.id, '40');
    expect(selectSplitSummary(useExpenseModalStore.getState())).toMatchObject({
        percentStatus: 'exact',
        percentCurrent: 100,
        percentDifference: 0,
    });

    store.setSplitMode(EXPENSE_SPLIT_MODES.SHARES);
    store.setSplitValue(user.id, '2');
    store.setSplitValue(friend.id, '3');
    expect(selectSplitSummary(useExpenseModalStore.getState())).toMatchObject({
        shareCount: 5,
        remainderAmount: 0,
        status: 'exact',
    });
});

test('builds shares payload from included users only', () => {
    initializeGroup([friend, thirdUser, user]);
    useExpenseModalStore.getState().setSplitMode(EXPENSE_SPLIT_MODES.SHARES);
    useExpenseModalStore.getState().setSplitValue(user.id, '1');
    useExpenseModalStore.getState().setSplitValue(friend.id, '2');
    useExpenseModalStore.getState().setSplitValue(thirdUser.id, '9');
    useExpenseModalStore.getState().setParticipantIncluded(thirdUser.id, false);

    expect(selectExpensePayload(useExpenseModalStore.getState(), 1)).toMatchObject({
        participantIds: [user.id, friend.id],
        sharingMode: {
            type: 'SHARES',
            shares: {
                [user.id]: '1',
                [friend.id]: '2',
            },
        },
    });
});

test('returns zero amount for an excluded user', () => {
    initializeGroup([friend, thirdUser, user]);
    useExpenseModalStore.getState().setParticipantIncluded(thirdUser.id, false);

    expect(selectUserAmount(useExpenseModalStore.getState(), thirdUser.id)).toBe(0);
});

const initializeDirectWithoutPreferredFriend = () => {
    // An edit of a direct expense opens without a preferred friend (expenseModalEditMapping).
    useExpenseModalStore.getState().initialize({
        context: 'friends',
        currentUser: user,
        defaultCurrency: 'USD',
        defaultCategory: 'food',
        skipCategory: false,
        groups: [],
        knownFriends: [friend, thirdUser],
    });
    useExpenseModalStore.getState().setAmount('100');
};

test.each([
    {
        name: 'Percent under',
        arrange: () => {
            initializeGroup();
            const store = useExpenseModalStore.getState();
            store.setSplitMode(EXPENSE_SPLIT_MODES.PERCENT);
            store.setSplitValue(user.id, '50');
            store.setSplitValue(friend.id, '40');
        },
        expected: {
            percentStatus: 'under',
            percentCurrent: 90,
            percentDifference: 10,
            assignedExactAmount: 90,
            remainderAmount: 10,
            status: 'under',
            isReady: true,
        },
    },
    {
        name: 'zero total',
        arrange: () => {
            initializeGroup();
            useExpenseModalStore.getState().setAmount('');
        },
        expected: {
            assignedExactAmount: 0,
            totalExactAmount: 0,
            remainderAmount: 0,
            status: 'exact',
            progressPercent: 0,
            isReady: true,
        },
    },
    {
        name: 'no participants',
        arrange: () => {
            initializeGroup();
            useExpenseModalStore.getState().toggleAllParticipants();
        },
        expected: {
            assignedExactAmount: 0,
            totalExactAmount: 100,
            remainderAmount: 100,
            status: 'under',
            progressPercent: 0,
            isReady: true,
        },
    },
    {
        name: 'JPY with a scale-4 remainder (an edit-loaded share)',
        arrange: () => {
            initializeGroup();
            const store = useExpenseModalStore.getState();
            store.setCurrency('JPY');
            store.setAmount('10');
            store.setSplitMode(EXPENSE_SPLIT_MODES.AMOUNTS);
            useExpenseModalStore.setState({
                amountShares: { [user.id]: '4.5', [friend.id]: '5' },
            });
        },
        expected: {
            assignedExactAmount: 9.5,
            totalExactAmount: 10,
            remainderAmount: 0.5,
            status: 'under',
            isReady: true,
        },
    },
    {
        name: 'Shares all zero',
        arrange: () => {
            initializeGroup();
            const store = useExpenseModalStore.getState();
            store.setSplitMode(EXPENSE_SPLIT_MODES.SHARES);
            store.setSplitValue(user.id, '0');
            store.setSplitValue(friend.id, '0');
        },
        expected: {
            shareCount: 0,
            assignedExactAmount: 0,
            remainderAmount: 100,
            status: 'under',
            isReady: true,
        },
    },
    {
        name: 'a direct expense that is not ready (three people included)',
        arrange: () => {
            initializeDirectWithoutPreferredFriend();
            useExpenseModalStore.getState().setSplitMode(EXPENSE_SPLIT_MODES.PERCENT);
            useExpenseModalStore.setState({
                includedParticipantIds: {
                    [user.id]: true,
                    [friend.id]: true,
                    [thirdUser.id]: true,
                },
                percentShares: { [user.id]: '34', [friend.id]: '33', [thirdUser.id]: '33' },
            });
        },
        expected: {
            isReady: false,
            assignedExactAmount: 0,
            remainderAmount: 100,
            percentStatus: 'exact',
            status: 'under',
        },
    },
])('#1012 split summary edge case: $name', ({ arrange, expected }) => {
    arrange();

    expect(selectSplitSummary(useExpenseModalStore.getState())).toMatchObject(expected);
});

test.each([
    { name: 'USD sub-cent', currency: 'USD', amount: '1', shares: ['0.4955', '0.5'] },
    { name: 'USD over', currency: 'USD', amount: '1', shares: ['0.5', '0.505'] },
    { name: 'JPY scale-4', currency: 'JPY', amount: '10', shares: ['4.5', '5'] },
])(
    '#1012 the caption remainder and the Amounts blocker difference are one value: $name',
    ({ currency, amount, shares: [mine = '0', theirs = '0'] }) => {
        initializeGroup();
        const store = useExpenseModalStore.getState();
        store.setCurrency(currency);
        store.setAmount(amount);
        store.setSplitMode(EXPENSE_SPLIT_MODES.AMOUNTS);
        useExpenseModalStore.setState({ amountShares: { [user.id]: mine, [friend.id]: theirs } });

        const state = useExpenseModalStore.getState();
        const summary = selectSplitSummary(state);
        const feedback = selectExpenseSubmitFeedback(state);

        expect(feedback?.difference).toBe(summary.remainderAmount);
        expect(feedback?.current).toBe(summary.assignedExactAmount);
        expect(feedback?.required).toBe(summary.totalExactAmount);
        expect(summary.remainderAmount).toBeGreaterThan(0);
    },
);
