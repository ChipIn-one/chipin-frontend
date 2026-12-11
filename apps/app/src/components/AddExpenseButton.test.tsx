import { Theme } from '@radix-ui/themes';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { Group, SelfUser } from 'api/chipin.types';
import { ROUTES } from 'constants/routes';
import { useAuthStore } from 'store/authStore';
import { useExpenseModalStore } from 'store/expenseModalStore';
import { usePinnedPrimaryStore } from 'store/pinnedPrimaryStore';
import { APP_MODES, useUiPrefsStore } from 'store/ui-prefs';
import { seedGroupsList } from 'test/groupsList';
import { createKnownUser, seedKnownUsers } from 'test/knownUsers';
import { clearSeededSelfUser, seedSelfUser } from 'test/selfUserSeed';

import { AddExpenseButton } from './AddExpenseButton';

import '@radix-ui/themes/styles.css';

import 'i18n/index';

const friend = createKnownUser('friend-1');

const groupCreator = {
    id: 'user-1',
    email: 'owner@example.com',
    displayName: 'Owner',
    firstName: 'Owner',
    lastName: null,
    picture: null,
    createdAt: 1,
    updatedAt: 1,
};

const selfUser = {
    id: 'user-1',
    email: 'owner@example.com',
    displayName: 'Owner',
    picture: null,
    role: 'USER',
    subscriptionUntil: null,
    inviteToken: 'invite-token-user',
    createdAt: 1,
    updatedAt: 1,
    settings: {
        defaultCurrency: 'USD',
        defaultCategory: 'food',
        timeFormat: '24h',
        language: 'en',
        theme: 'system',
        simplifyDebts: true,
        skipCategory: false,
        soloModeByDefault: false,
        saveGroupExpensesToSolo: false,
        sex: 'male',
    },
} satisfies SelfUser;

const groupMember = {
    ...groupCreator,
    id: 'user-2',
    email: 'member@example.com',
    displayName: 'Member',
    firstName: 'Member',
};

const singleMemberGroup = {
    id: 'group-1',
    name: 'Group',
    inviteToken: 'invite-token',
    description: null,
    creator: groupCreator,
    members: [{ user: groupCreator, balancesByCurrency: {} }],
    createdAt: 1,
    updatedAt: 1,
    coverUrl: null,
    simplifyDebts: true,
    type: 'OTHER',
    role: 'OWNER',
    status: 'ACTIVE',
    lastUsedCurrency: null,
    recentActivities: {
        items: [],
        nextCursor: null,
    },
} satisfies Group;

const readyGroup = {
    ...singleMemberGroup,
    members: [
        { user: groupCreator, balancesByCurrency: {} },
        { user: groupMember, balancesByCurrency: {} },
    ],
} satisfies Group;

const renderButton = (pathname: string, type: 'mobile' | 'desktop' = 'mobile') => {
    return render(
        <MemoryRouter initialEntries={[pathname]}>
            <Theme>
                <AddExpenseButton type={type} />
            </Theme>
        </MemoryRouter>,
    );
};

const scrollTo = (y: number) => {
    act(() => {
        Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
        window.dispatchEvent(new Event('scroll'));
    });
};

afterEach(() => {
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
});

// The groups list has loaded without a group.
const resolveGlobalTargets = () => {
    seedGroupsList([]);
};

beforeEach(() => {
    useAuthStore.setState({ status: 'authenticated' });
    useUiPrefsStore.setState({ appMode: APP_MODES.GROUP });
    useExpenseModalStore.getState().reset();
    seedSelfUser(selfUser);
});

test.each(['mobile', 'desktop'] as const)(
    'EXP-061 hides the unresolved %s Add Expense action',
    type => {
        renderButton(ROUTES.DASHBOARD, type);

        expect(
            screen.queryByRole('button', {
                name: 'Add expense',
            }),
        ).toBeNull();
    },
);

test('EXP-061 hides the friend target while the known users have not loaded', () => {
    renderButton(ROUTES.DASHBOARD);

    expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
});

test('EXP-061 does not expose Add Expense before current user resolves', () => {
    resolveGlobalTargets();
    // Before the first self load the self query has no user.
    clearSeededSelfUser();
    seedKnownUsers([friend]);

    renderButton(ROUTES.DASHBOARD);

    expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
});

test('EXP-061 does not expose Add Expense when self request resolves without a user', () => {
    resolveGlobalTargets();
    clearSeededSelfUser();
    seedKnownUsers([friend]);

    renderButton(ROUTES.DASHBOARD);

    expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
});

test.each([ROUTES.DASHBOARD, ROUTES.ACTIVITY, ROUTES.SETTINGS])(
    'EXP-060 uses the global friend target rule on %s',
    route => {
        resolveGlobalTargets();
        seedKnownUsers([friend]);

        renderButton(route);

        expect(screen.getByRole('button', { name: 'Add expense' })).toBeTruthy();
    },
);

test.each([ROUTES.DASHBOARD, ROUTES.ACTIVITY, ROUTES.SETTINGS])(
    'EXP-060 excludes a one-member group from global targets on %s',
    route => {
        resolveGlobalTargets();
        seedGroupsList([singleMemberGroup]);

        renderButton(route);

        expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
    },
);

test('EXP-060 hides the global action when resolved targets are empty', () => {
    resolveGlobalTargets();

    renderButton(ROUTES.DASHBOARD);

    expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
});

test.each(['mobile', 'desktop'] as const)(
    'EXP-060 hides the %s Add Expense action on the welcome Dashboard',
    type => {
        // Welcome state: groups and known users both resolved as empty.
        resolveGlobalTargets();
        seedKnownUsers([]);

        renderButton(ROUTES.DASHBOARD, type);

        expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
    },
);

test('EXP-060 keeps the shown page-header Add Expense primary on the non-welcome Dashboard', () => {
    resolveGlobalTargets();
    seedGroupsList([readyGroup]);

    renderButton(ROUTES.DASHBOARD, 'desktop');

    const button = screen.getByRole('button', { name: 'Add expense' });

    expect(button.getAttribute('data-variant')).toBe('primary');
});

test.each([APP_MODES.GROUP, APP_MODES.SOLO])(
    'renders the same FAB, without a mode variant, in %s mode (#1035)',
    appMode => {
        useUiPrefsStore.setState({ appMode });
        resolveGlobalTargets();
        seedKnownUsers([friend]);

        renderButton(ROUTES.DASHBOARD, 'mobile');

        const fab = screen.getByRole('button', { name: 'Add expense' });

        // The FAB has no label text, only its translated name, and no group/solo variant.
        expect(fab.textContent).toBe('');
        expect(fab.hasAttribute('data-variant')).toBe(false);
        expect(fab.getAttribute('data-hidden')).toBe('false');
    },
);

test.each(['desktop'] as const)(
    'renders the %s Add Expense as the DS primary Button with its label (#1035)',
    type => {
        resolveGlobalTargets();
        seedKnownUsers([friend]);

        renderButton(ROUTES.DASHBOARD, type);

        const button = screen.getByRole('button', { name: 'Add expense' });

        expect(button.getAttribute('data-variant')).toBe('primary');
        expect(button.textContent).toBe('Add expense');
    },
);

test('hides the FAB on scroll down and shows it again on scroll up (#1035)', () => {
    resolveGlobalTargets();
    seedKnownUsers([friend]);
    renderButton(ROUTES.DASHBOARD, 'mobile');
    const fab = () => screen.getByRole('button', { name: 'Add expense', hidden: true });

    // A shown FAB lifts the toast (#1011); a hidden one is no anchor.
    expect(fab().hasAttribute('data-toast-anchor')).toBe(true);

    scrollTo(200);
    expect(fab().getAttribute('data-hidden')).toBe('true');
    expect(fab().hasAttribute('data-toast-anchor')).toBe(false);

    scrollTo(100);
    expect(fab().getAttribute('data-hidden')).toBe('false');
    expect(fab().hasAttribute('data-toast-anchor')).toBe(true);

    scrollTo(300);
    expect(fab().getAttribute('data-hidden')).toBe('true');

    // A nudge under the threshold keeps the state; the top always shows it.
    scrollTo(297);
    expect(fab().getAttribute('data-hidden')).toBe('true');

    scrollTo(0);
    expect(fab().getAttribute('data-hidden')).toBe('false');
});

test('keeps the FAB shown while it has the focus and hides it after blur (#1035)', () => {
    resolveGlobalTargets();
    seedKnownUsers([friend]);
    renderButton(ROUTES.DASHBOARD, 'mobile');
    const fab = () => screen.getByRole('button', { name: 'Add expense', hidden: true });

    act(() => fab().focus());
    scrollTo(200);
    expect(fab().getAttribute('data-hidden')).toBe('false');
    expect(document.activeElement).toBe(fab());

    act(() => fab().blur());
    expect(fab().getAttribute('data-hidden')).toBe('true');
});

test('hides the FAB on scroll down while a tap, not a keyboard, focused it (#1035)', () => {
    // jsdom 31 matches `:focus-visible` on any focus (no input-modality heuristic); a browser does
    // not match it for the focus a tap gives the FAB (Android, or the dialog returning focus).
    const matches = Element.prototype.matches;
    const matchesSpy = vi.spyOn(Element.prototype, 'matches').mockImplementation(function (
        this: Element,
        selectors: string,
    ) {
        return selectors === ':focus-visible' ? false : matches.call(this, selectors);
    });
    resolveGlobalTargets();
    seedKnownUsers([friend]);
    renderButton(ROUTES.DASHBOARD, 'mobile');
    const fab = () => screen.getByRole('button', { name: 'Add expense', hidden: true });

    act(() => fab().focus());
    expect(matchesSpy).toHaveBeenCalledWith(':focus-visible');
    scrollTo(200);

    // The focus stays, but only a keyboard focus keeps the FAB shown.
    expect(document.activeElement).toBe(fab());
    expect(fab().getAttribute('data-hidden')).toBe('true');
    expect(fab().hasAttribute('data-toast-anchor')).toBe(false);
});

test('opens Add Expense from the page-header primary', () => {
    resolveGlobalTargets();
    seedKnownUsers([friend]);

    renderButton(ROUTES.DASHBOARD, 'desktop');

    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));

    expect(useExpenseModalStore.getState().isOpened).toBe(true);
});

test('EXP-060 shows Add Expense for a two-member group', () => {
    resolveGlobalTargets();
    seedGroupsList([readyGroup]);

    renderButton(ROUTES.DASHBOARD);

    expect(screen.getByRole('button', { name: 'Add expense' })).toBeTruthy();
});

test('EXP-060 Friends ignores a ready group when there is no friend', () => {
    resolveGlobalTargets();
    seedGroupsList([readyGroup]);

    renderButton(ROUTES.FRIENDS);

    expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
});

test('EXP-060 Friends shows Add Expense when a friend is resolved', () => {
    seedKnownUsers([friend]);

    renderButton(ROUTES.FRIENDS);

    expect(screen.getByRole('button', { name: 'Add expense' })).toBeTruthy();
});

test('EXP-060 Group hides Add Expense with one member', () => {
    seedGroupsList([singleMemberGroup]);

    renderButton(`${ROUTES.GROUP}/group-1`);

    expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
});

test('EXP-060 Group shows Add Expense with enough members', () => {
    seedGroupsList([readyGroup]);

    renderButton(`${ROUTES.GROUP}/group-1`);

    expect(screen.getByRole('button', { name: 'Add expense' })).toBeTruthy();
});

test('EXP-061 hides Add Expense after target-load failure without a valid target', () => {
    // The groups list failed to load: nothing cached.

    renderButton(ROUTES.DASHBOARD);

    expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
});

test.each([ROUTES.DASHBOARD, ROUTES.FRIENDS])(
    'EXP-061 retains confirmed friend action while refreshing on %s',
    route => {
        // Cached friends stay a resolved target while the query refetches.
        seedKnownUsers([friend]);

        renderButton(route);

        expect(screen.getByRole('button', { name: 'Add expense' })).toBeTruthy();
    },
);

test.each([ROUTES.DASHBOARD, `${ROUTES.GROUP}/group-1`])(
    'EXP-061 retains confirmed group action while refreshing on %s',
    route => {
        // Cached groups stay a resolved target while the list refetches.
        seedGroupsList([readyGroup]);

        renderButton(route);

        expect(screen.getByRole('button', { name: 'Add expense' })).toBeTruthy();
    },
);

test('EXP-061 retains Add Expense during a confirmed user profile refresh', () => {
    resolveGlobalTargets();
    seedSelfUser(selfUser);
    seedKnownUsers([friend]);

    renderButton(ROUTES.DASHBOARD);

    expect(screen.getByRole('button', { name: 'Add expense' })).toBeTruthy();
});

test('EXP-061 never trusts friend targets before the first known users load', () => {
    renderButton(ROUTES.FRIENDS);

    expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
});

test('EXP-061 never trusts unconfirmed groups during initial loading', () => {
    // The groups list has not loaded yet: nothing cached.

    renderButton(ROUTES.DASHBOARD);

    expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
});

test('opens Add Expense when a valid target exists', () => {
    resolveGlobalTargets();
    seedKnownUsers([friend]);

    renderButton(ROUTES.DASHBOARD);

    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }));

    expect(useExpenseModalStore.getState().isOpened).toBe(true);
});

test('EXP-060 keeps global Add Expense for a friend even if a one-member group exists', () => {
    resolveGlobalTargets();
    seedKnownUsers([friend]);
    seedGroupsList([singleMemberGroup]);

    renderButton(ROUTES.DASHBOARD);

    expect(screen.getByRole('button', { name: 'Add expense' })).toBeTruthy();
});

test('EXP-060 excludes a one-member group on its own route even with a direct friend', () => {
    resolveGlobalTargets();
    seedKnownUsers([friend]);
    seedGroupsList([singleMemberGroup]);

    renderButton(`${ROUTES.GROUP}/group-1`);

    expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
});

test('#1180 the FAB hides while a pinned page primary shows; the desktop primary stays', () => {
    resolveGlobalTargets();
    seedGroupsList([readyGroup]);
    seedKnownUsers([friend]);
    let unregister: (() => void) | undefined;

    renderButton(ROUTES.DASHBOARD, 'mobile');
    expect(screen.getByRole('button', { name: 'Add expense' })).toBeTruthy();

    act(() => {
        unregister = usePinnedPrimaryStore.getState().register();
    });
    expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();

    act(() => {
        unregister?.();
    });
    expect(screen.getByRole('button', { name: 'Add expense' })).toBeTruthy();
});
