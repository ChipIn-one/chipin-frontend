// The capture recipes (#998): the prose `setup.steps` of each manifest row
// (docs/design-system/screens.manifest.json) as helper and locator code. `open` runs once per
// variant, after the width and colour scheme are set (layouts swap controls between phone and
// desktop, and the site applies the theme only at load); `prepare` runs once per row, for steps
// that write (a settlement). A row without a recipe
// is "missing" and fails the run by name (captureModel.ts `computeRecipeCoverage`).
import { expect, type Locator, type Page, type Response } from '@playwright/test';

import { lsKeyOnboardingPending } from '../../src/constants/localstorage';
import type { ScreenEntry } from '../../src/test/screenManifest';
import {
    escapeRegExp,
    expectExpenseDialogMembers,
    groupSettleUpOpener,
    isDesktopLayout,
    openExpenseSplitSheet,
    openGroupTab,
    settledStatus,
    visibleOne,
} from '../support/ui';

import type { ScenarioData } from './scenarios';

// The groups list read of a row's first page can include the dev server compiling the app (cold
// start of a worker), which outlasts the 20 s action timeout of the capture config.
const GROUPS_LIST_TIMEOUT = 45_000;

const isGroupsListRead = (response: Response): boolean =>
    response.request().method() === 'GET' && new URL(response.url()).pathname === '/api/groups';

/**
 * `gotoAfterGroupsList` of e2e/support/ui.ts with its own 45 s wait: opens `path` and resolves once
 * the groups list (read when the session is restored) has loaded.
 */
const gotoAfterGroupsList = async (page: Page, path: string): Promise<void> => {
    const groupsList = page.waitForResponse(isGroupsListRead, { timeout: GROUPS_LIST_TIMEOUT });
    await page.goto(path);
    const response = await groupsList;
    await response.finished();

    expect(response.ok(), 'GET /groups status').toBe(true);
};

const openGroupWithGroupsList = (page: Page, id: string): Promise<void> =>
    gotoAfterGroupsList(page, `/group/${id}`);

const isLedgerWrite = (response: Response): boolean =>
    response.request().method() === 'POST' &&
    new URL(response.url()).pathname === '/api/ledger/entries';

export interface CaptureContext {
    page: Page;
    row: ScreenEntry;
    scenario: ScenarioData;
    /** Path params found by `prepare` or `open` (`parentActivityId`), next to the scenario's. */
    params: Record<string, string>;
    /** The row's path with its params filled in. */
    path: () => string;
    /** Resolves once a `hang` mock of the row has held a request since this `open` started. */
    waitForHeldRequest: () => Promise<void>;
}

export interface Recipe {
    /** Once per row, before the mocks are installed: steps that write. */
    prepare?: (context: CaptureContext) => Promise<void>;
    /** Once per variant: opens the row's state and waits until it is shown. */
    open: (context: CaptureContext) => Promise<void>;
    /**
     * The page loads its next feed page when the end of the list comes on screen: its PNG keeps
     * the window height instead of growing to the page (which would load page after page).
     */
    feed?: boolean;
}

// Error states retry before they show (TanStack Query backoff), so they get a longer wait.
const ERROR_STATE_TIMEOUT = 45_000;

const dialog = (page: Page, name?: string | RegExp): Locator =>
    visibleOne(page.getByRole('dialog', { name }).or(page.getByRole('alertdialog', { name })));

const retryButton = (page: Page): Locator =>
    visibleOne(page.getByRole('button', { name: /^(Retry|Try again)$/ }));

const expectVisibleText = async (page: Page, text: string | RegExp): Promise<void> => {
    await expect(visibleOne(page.getByText(text))).toBeVisible();
};

const clickButton = async (scope: Page | Locator, name: string | RegExp): Promise<void> => {
    await visibleOne(scope.getByRole('button', { name, exact: typeof name === 'string' })).click();
};

/** The row's path on a signed-in page, once the session is restored (the groups list is read). */
const visitSignedIn = (context: CaptureContext): Promise<void> =>
    gotoAfterGroupsList(context.page, context.path());

/** The row's path without waiting for any read (a mocked read, an anonymous page). */
const visit = async (context: CaptureContext): Promise<void> => {
    await context.page.goto(context.path());
};

const groupId = (context: CaptureContext): string => {
    if (!context.scenario.groupId) {
        throw new Error(`${context.row.id}: the scenario has no group`);
    }

    return context.scenario.groupId;
};

/**
 * KB USR-110/111 (#140): first-run step 1 of user A. A provisioned user is not signed in through
 * Google, so no exchange says `is_new_user`: the device mark is set as that sign-in would, then
 * the page is reloaded and step 1 comes before Home.
 */
const openFirstRunStep1 = async (context: CaptureContext): Promise<void> => {
    const userId = context.scenario.users.A?.id;

    if (!userId) {
        throw new Error(`${context.row.id}: the scenario has no user A`);
    }
    await visitSignedIn(context);
    await context.page.evaluate(key => {
        // eslint-disable-next-line no-restricted-properties -- runs in the page: the app's typed helpers are not there; the value is the JSON `true` the app writes.
        window.localStorage.setItem(key, 'true');
    }, lsKeyOnboardingPending(userId));
    await context.page.reload();
    await expect(
        visibleOne(context.page.getByRole('button', { name: 'Continue', exact: true })),
    ).toBeVisible();
};

const recipe = (open: Recipe['open'], prepare?: Recipe['prepare']): Recipe =>
    prepare ? { open, prepare } : { open };

/** Opens the row's path and waits for a visible text. */
const showsText = (text: string | RegExp, signedIn = true): Recipe =>
    recipe(async context => {
        await (signedIn ? visitSignedIn(context) : visit(context));
        await expectVisibleText(context.page, text);
    });

/** Opens the row's path; a `hang` mock then holds the read the loading state waits for. */
const holdsRead = (): Recipe =>
    recipe(async context => {
        await visit(context);
        await context.waitForHeldRequest();
    });

/** Opens the row's path; a failing mock then shows the load error with its Retry. */
const showsLoadError = (): Recipe =>
    recipe(async context => {
        await visit(context);
        await expect(retryButton(context.page)).toBeVisible({ timeout: ERROR_STATE_TIMEOUT });
    });

/** Scrolls a feed down until the soft Retry of its failed next page shows. */
const scrollToNextPageError = async (page: Page): Promise<void> => {
    await expect(async () => {
        await page.mouse.wheel(0, 10_000);
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await expect(retryButton(page)).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: ERROR_STATE_TIMEOUT });
};

/**
 * Scrolls a feed down until `target` shows: a feed loads its next page near its end, and an entry
 * of the long-content scenario may sit on a later page.
 */
const scrollUntilVisible = async (page: Page, target: Locator): Promise<void> => {
    await expect(async () => {
        if ((await target.filter({ visible: true }).count()) === 0) {
            await page.mouse.wheel(0, 2_000);
        }
        await expect(visibleOne(target)).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: ERROR_STATE_TIMEOUT });
};

const LONG_DESCRIPTION = /^E2E very long expense description/;

/** `/activity`, then the feed row of an entry: its details page. Records `parentActivityId`. */
const openActivityDetails = async (context: CaptureContext, row: Locator): Promise<void> => {
    const { page } = context;
    await gotoAfterGroupsList(page, '/activity');
    await scrollUntilVisible(page, row);
    await visibleOne(row).click();
    // From `lg` a row selects itself for the details pane (ACT-043, #1235): its Open goes on.
    if (isDesktopLayout(page)) {
        await page
            .getByRole('complementary', { name: 'Activity details' })
            .getByRole('link', { name: /^Open (expense|settlement)$/ })
            .click();
    }
    await expect(page).toHaveURL(/\/activity\/[^/?#]+$/);
    const parentActivityId = new URL(page.url()).pathname.split('/').pop();
    if (parentActivityId) {
        context.params.parentActivityId = parentActivityId;
    }
};

const dinnerRow = (page: Page): Locator => page.getByRole('link').filter({ hasText: 'E2E dinner' });

/**
 * The Update or Delete action of the open activity details. On a narrow screen the actions sit in
 * a collapsed disclosure, which is opened first (as in specs/money/edit-delete-expense.spec.ts).
 */
const clickDetailsAction = async (page: Page, action: 'Update' | 'Delete'): Promise<void> => {
    const button = page.getByRole('button', { name: action, exact: true });
    const collapsed = page.locator('summary');
    await expect(visibleOne(button.or(collapsed))).toBeVisible();
    if ((await button.filter({ visible: true }).count()) === 0) {
        await visibleOne(collapsed).click();
    }
    await visibleOne(button).click();
};

/** The group's Settings tab, then a button in it, then its dialog. */
const settingsDialog = (button: string | RegExp): Recipe =>
    recipe(async context => {
        const panel = await openGroupTab(context.page, groupId(context), 'Settings');
        // At 390 px the floating Add expense button can cover these last buttons of the page, and
        // a pointer click would hit it: open the dialog with the keyboard instead.
        const target = visibleOne(
            panel.getByRole('button', { name: button, exact: typeof button === 'string' }),
        );
        await target.focus();
        await target.press('Enter');
        await expect(dialog(context.page)).toBeVisible();
    });

/**
 * From `lg` the friends page folds the friends with nothing owed into one "Settled up" row
 * (USR-014, #1235): this waits for the loaded list and, with `expand`, opens that row in place so
 * their rows are listed as below `lg`. Below `lg` nothing is folded.
 */
const showSettledFriends = async (page: Page, expand: boolean): Promise<void> => {
    if (!isDesktopLayout(page)) {
        return;
    }
    const toggle = page.getByRole('button', { name: /^Settled up/ });
    // The list has loaded: the folded row, or "With balances" when no friend is settled.
    await expect(
        toggle.or(page.getByRole('heading', { name: 'With balances', exact: true })).first(),
    ).toBeVisible();
    if (expand && (await toggle.count()) > 0) {
        if ((await toggle.getAttribute('aria-expanded')) === 'false') {
            await toggle.click();
        }
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    }
};

/**
 * The friends page showing `text` in a friend's row. In the capture scenarios every friend is
 * settled (the page lists only direct balances), so from `lg` the folded "Settled up" row stands
 * for them unless `expand` opens it (USR-014).
 */
const showsFriend = (text: string, expand: boolean): Recipe =>
    recipe(async context => {
        await visitSignedIn(context);
        if (isDesktopLayout(context.page)) {
            await showSettledFriends(context.page, expand);
            if (!expand) {
                return;
            }
        }
        await expectVisibleText(context.page, text);
    });

/** The friends page, a friend's "More actions" menu, then one of its items. */
const openFriendMenuItem = async (page: Page, friend: string, item: string): Promise<void> => {
    await gotoAfterGroupsList(page, '/friends');
    // The scenarios' friends are settled: from `lg` their rows are under the folded row.
    await showSettledFriends(page, true);
    await clickButton(page, `More actions for ${friend}`);
    await visibleOne(page.getByRole('menuitem', { name: item })).click();
};

/** The friends page, a friend's "More actions" menu, then one of its items and its dialog. */
const friendMenuDialog = (friend: string, item: string, prepare?: Recipe['prepare']): Recipe =>
    recipe(async context => {
        await openFriendMenuItem(context.page, friend, item);
        await expect(dialog(context.page)).toBeVisible();
    }, prepare);

/**
 * A direct expense with A, entered by B in the UI (the provisioning client has no direct expense):
 * the friends page lists only direct balances (entities/users/model/friendsView.ts), and its
 * "Settle up" menu item exists only for a friend with one. The group debt of the scenario does
 * not count there.
 */
const addDirectExpenseWithA = async (context: CaptureContext): Promise<void> => {
    const { page } = context;
    await openFriendMenuItem(page, 'E2E A', 'Add expense');
    const editor = dialog(page, 'New expense');
    await editor.getByRole('textbox', { name: 'Amount', exact: true }).fill('20');
    await editor.getByRole('textbox', { name: 'Description', exact: true }).fill('E2E taxi');
    // The write has reached the server before the friends page is opened again.
    const [response] = await Promise.all([
        page.waitForResponse(isLedgerWrite),
        editor.getByRole('button', { name: 'Add expense', exact: true }).click(),
    ]);
    expect(response.status(), 'POST /ledger/entries status').toBeLessThan(300);
    await expect(page.getByRole('dialog', { name: 'New expense' })).toBeHidden();
};

/** The Add expense editor on the group page, its group's members listed. */
const openGroupExpenseEditor = async (
    context: CaptureContext,
    member: string,
): Promise<Locator> => {
    const { page } = context;
    await openGroupWithGroupsList(page, groupId(context));
    await clickButton(page, 'Add expense');
    const editor = dialog(page, 'New expense');
    await expectExpenseDialogMembers(editor, member);

    return editor;
};

const LONG_MEMBER = 'E2E Member 1 with a rather long display name';

const SITE_ROW: Recipe = recipe(async context => {
    await visit(context);
    await context.page.waitForLoadState('load');
});

/** Screen id → recipe. Keep the keys in manifest order. */
const BASE_RECIPES: Readonly<Record<string, Recipe>> = {
    login: showsText('Continue with Google', false),
    'login.return-to': recipe(async ({ page }) => {
        await page.goto('/settings');
        await expect(page).toHaveURL(/\/login\?returnTo=/);
        await expectVisibleText(page, 'Continue with Google');
    }),
    'login.in-app-browser': showsText('Google sign-in is off in Instagram', false),
    'oauth-callback.signing-in': recipe(async context => {
        await visit(context);
        await context.waitForHeldRequest();
        await expectVisibleText(context.page, 'Signing you in…');
    }),

    dashboard: showsText('E2E Trip'),
    'dashboard.welcome': showsText('Split costs with friends'),
    'dashboard.first-run-currency': recipe(openFirstRunStep1),
    'dashboard.first-run-how': recipe(async context => {
        // KB USR-115: Continue saves A's default currency (the suggestion) and opens step 2.
        await openFirstRunStep1(context);
        await clickButton(context.page, 'Continue');
        await expect(
            visibleOne(context.page.getByRole('button', { name: 'Skip', exact: true })),
        ).toBeVisible();
    }),
    'dashboard.empty': recipe(visitSignedIn),
    'dashboard.loading': holdsRead(),
    'dashboard.error': showsLoadError(),
    'dashboard.refresh-error': recipe(async context => {
        await visitSignedIn(context);
        await expect(retryButton(context.page)).toBeVisible({ timeout: ERROR_STATE_TIMEOUT });
    }),
    'dashboard.offline': showsText(/^You are owed\b/),
    'dashboard.long-content': showsText(/^E2E Weekend in the mountains/),
    'dashboard.groups-no-match': recipe(async context => {
        const { page } = context;
        await visitSignedIn(context);
        const search = page.getByRole('searchbox', { name: 'Search groups' });
        const textbox = page.getByRole('textbox', { name: 'Search groups' });
        const field = search.or(textbox);
        // On some layouts the field opens from a "Search groups" button first.
        if ((await field.filter({ visible: true }).count()) === 0) {
            await clickButton(page, 'Search groups');
        }
        await visibleOne(field).fill('zzz no match');
        await expectVisibleText(page, 'No groups found');
    }),

    group: recipe(async context => {
        await openGroupWithGroupsList(context.page, groupId(context));
        await expectVisibleText(context.page, 'E2E dinner');
    }),
    'group.balances': recipe(async context => {
        const panel = await openGroupTab(context.page, groupId(context), 'Balances');
        await expect(groupSettleUpOpener(panel)).toBeVisible();
    }),
    'group.balances.settled': recipe(async context => {
        const panel = await openGroupTab(context.page, groupId(context), 'Balances');
        await expect(settledStatus(panel)).toBeVisible();
    }),
    'group.settings': recipe(async context => {
        const panel = await openGroupTab(context.page, groupId(context), 'Settings');
        // GRP-066: from `lg` the Settings tab is the form of section cards (Group, Danger zone).
        if (isDesktopLayout(context.page)) {
            await expect(panel.getByRole('region', { name: 'Danger zone' })).toBeVisible();
            return;
        }
        await expect(
            visibleOne(panel.getByRole('button', { name: 'Invite people', exact: true })),
        ).toBeVisible();
    }),
    'group.solo': recipe(context => openGroupWithGroupsList(context.page, groupId(context))),
    'group.empty': recipe(async context => {
        await openGroupWithGroupsList(context.page, groupId(context));
        // #1180: the pinned Add the first expense on a phone (the FAB hides), the header Add
        // expense from `sm`.
        await expect(
            visibleOne(context.page.getByRole('button', { name: /^Add (the first )?expense$/ })),
        ).toBeVisible();
    }),
    'group.loading': holdsRead(),
    'group.error': showsLoadError(),
    'group.not-found': showsText('It may have been deleted, or you are no longer a member.'),
    'group.invalid-id': recipe(visitSignedIn),
    'group.offline': recipe(async context => {
        await openGroupWithGroupsList(context.page, groupId(context));
        await expectVisibleText(context.page, 'E2E dinner');
    }),
    'group.next-page-error': recipe(async context => {
        await openGroupWithGroupsList(context.page, groupId(context));
        await expectVisibleText(context.page, /^E2E expense \d+$/);
        await scrollToNextPageError(context.page);
    }),
    'group.long-content': recipe(async context => {
        await openGroupWithGroupsList(context.page, groupId(context));
        await scrollUntilVisible(context.page, context.page.getByText(LONG_DESCRIPTION));
        await context.page.evaluate(() => window.scrollTo(0, 0));
    }),

    'group-join': recipe(async context => {
        await visit(context);
        // #1289: the preview names the group ("Join <group>?").
        await expect(context.page.getByRole('heading', { name: /^Join .+\?$/ })).toBeVisible();
        // Enabled once the session is restored (#730) and the preview has loaded.
        await expect(
            context.page.getByRole('button', { name: 'Join group', exact: true }),
        ).toBeEnabled();
    }),
    'group-join.joining': recipe(async context => {
        await visit(context);
        await context.page.getByRole('button', { name: 'Join group', exact: true }).click();
        await context.waitForHeldRequest();
    }),
    // #1289: an unknown token is invalid as soon as its preview answers 404, before any Join.
    'group-join.invalid': recipe(async context => {
        await visit(context);
        await expectVisibleText(context.page, 'This invite link is not valid');
    }),
    'group-join.error': recipe(async context => {
        await visit(context);
        await context.page.getByRole('button', { name: 'Join group', exact: true }).click();
        await expect(retryButton(context.page)).toBeVisible({ timeout: ERROR_STATE_TIMEOUT });
    }),
    'group-join.preview-error': recipe(async context => {
        await visit(context);
        await expect(retryButton(context.page)).toBeVisible({ timeout: ERROR_STATE_TIMEOUT });
    }),
    'friend-join.invalid': recipe(async context => {
        await visit(context);
        await context.page.getByRole('button', { name: 'Accept', exact: true }).click();
        await expectVisibleText(context.page, 'This invite link is not valid');
    }),

    activity: showsText('E2E dinner'),
    'activity.empty': showsText('Recent expenses and settlements will appear here.'),
    'activity.filtered-empty': recipe(async context => {
        const { page } = context;
        await visitSignedIn(context);
        await expectVisibleText(page, 'E2E dinner');
        const filter = page
            .getByRole('radio', { name: 'Settlements' })
            .or(page.getByRole('tab', { name: 'Settlements' }))
            .or(page.getByRole('button', { name: 'Settlements', exact: true }));
        await visibleOne(filter).click();
        await expectVisibleText(page, 'Nothing matches this filter');
    }),
    'activity.loading': holdsRead(),
    'activity.error': showsLoadError(),
    'activity.offline': showsText('E2E dinner'),
    'activity.offline-no-data': recipe(async ({ page }) => {
        await gotoAfterGroupsList(page, '/dashboard');
        await expectVisibleText(page, 'E2E dinner');
        await page.context().setOffline(true);
        await visibleOne(page.getByRole('link', { name: 'Activity', exact: true })).click();
        await expect(page).toHaveURL(/\/activity$/);
        await expectVisibleText(page, /^No network/);
    }),
    'activity.next-page-error': recipe(async context => {
        await visitSignedIn(context);
        await expectVisibleText(context.page, /^E2E expense \d+$/);
        await scrollToNextPageError(context.page);
    }),
    'activity.long-content': recipe(async context => {
        await visitSignedIn(context);
        await scrollUntilVisible(context.page, context.page.getByText(LONG_DESCRIPTION));
        await context.page.evaluate(() => window.scrollTo(0, 0));
    }),

    'activity-details': recipe(async context => {
        await openActivityDetails(context, dinnerRow(context.page));
        await expect(
            visibleOne(
                context.page
                    .getByRole('button', { name: 'Update', exact: true })
                    .or(context.page.locator('summary')),
            ),
        ).toBeVisible();
    }),
    'activity-details.settlement': recipe(
        async context => {
            const { page } = context;
            await openActivityDetails(
                context,
                page.getByRole('link').filter({ has: page.getByText(/^You paid\b/) }),
            );
            await expectVisibleText(page, /\bpaid\b/);
        },
        // As B (the debtor): a partial payment of the 15 USD debt to A, as in settle-up.spec.ts.
        async context => {
            const { page } = context;
            const panel = await openGroupTab(page, groupId(context), 'Balances');
            await groupSettleUpOpener(panel).click();
            await dialog(page, 'Choose a debt')
                .getByRole('button', { name: new RegExp(escapeRegExp('E2E A')) })
                .click();
            const payment = dialog(page, 'Settle up');
            await payment.getByLabel('Payment amount').fill('7.5');
            await payment.getByRole('button', { name: /^Record / }).click();
            await expect(page.getByRole('dialog', { name: 'Settle up' })).toBeHidden();
        },
    ),
    'activity-details.loading': recipe(async context => {
        await openActivityDetails(context, dinnerRow(context.page));
        await context.waitForHeldRequest();
    }),
    'activity-details.error': recipe(async context => {
        await openActivityDetails(context, dinnerRow(context.page));
        await expectVisibleText(context.page, "Couldn't load activity updates");
    }),
    'activity-details.offline': recipe(async context => {
        await openActivityDetails(context, dinnerRow(context.page));
        // The breadcrumb names the entry's kind once its history has loaded (before, offline or
        // failed with nothing cached, it says "Activity details"): the history is then cached.
        await expectVisibleText(context.page, 'Expense history');
    }),
    'activity-details.unavailable': recipe(visitSignedIn),
    'activity-details.invalid-id': recipe(visitSignedIn),
    'activity-details.long-content': recipe(context =>
        openActivityDetails(
            context,
            // The link's text starts with other cells (avatar, payer), so match the description node.
            context.page
                .getByRole('link')
                .filter({ has: context.page.getByText(LONG_DESCRIPTION) }),
        ),
    ),

    friends: showsFriend('E2E B', false),
    // FriendInviteEmptyState is the invite onboarding (components/invite-onboarding): its card.
    'friends.empty': recipe(async context => {
        await visitSignedIn(context);
        await expect(
            visibleOne(context.page.getByRole('button', { name: 'Invite friends', exact: true })),
        ).toBeVisible();
    }),
    'friends.settled': showsFriend('E2E B', true),
    'friends.loading': holdsRead(),
    'friends.error': showsLoadError(),
    'friends.offline': showsFriend('E2E B', false),
    'friends.long-content': showsFriend(LONG_MEMBER, true),

    settings: showsText(/^Profile$/),
    'settings.loading': holdsRead(),
    'settings.offline': showsText(/^Profile$/),
    'settings.long-content': showsText(/^Profile$/),

    'not-found': recipe(visit),
    'not-found.signed-in': recipe(visitSignedIn),
    'app.backend-unavailable': recipe(async context => {
        await visit(context);
        await expect(visibleOne(context.page.getByText('ChipIn is unavailable'))).toBeVisible({
            timeout: ERROR_STATE_TIMEOUT,
        });
    }),
    'app.update-required': recipe(async context => {
        await visit(context);
        await expect(visibleOne(context.page.getByText('App update required'))).toBeVisible({
            timeout: ERROR_STATE_TIMEOUT,
        });
    }),

    'modal.sign-in': recipe(async context => {
        await visit(context);
        await clickButton(context.page, 'Sign in');
        await expect(dialog(context.page)).toBeVisible();
    }),
    'modal.first-run-currency-picker': recipe(async context => {
        // KB USR-112: the row of step 1 opens the picker, the suggestion first.
        await openFirstRunStep1(context);
        await visibleOne(context.page.getByRole('button', { name: /Change/ })).click();
        await expect(dialog(context.page, 'Default currency')).toBeVisible();
    }),
    'modal.create-group': recipe(async context => {
        await visitSignedIn(context);
        await clickButton(context.page, /^Create group\b/);
        await expect(dialog(context.page, 'New group')).toBeVisible();
    }),
    'modal.create-group.validation': recipe(async context => {
        await visitSignedIn(context);
        await clickButton(context.page, /^Create group\b/);
        // #1025: without a name Create group is dimmed (`aria-disabled`) with a calm hint; the
        // required-name message shows once the name field was touched and left empty.
        const form = dialog(context.page, 'New group');
        const name = form.getByRole('textbox', { name: 'Group name' });
        await name.fill('x');
        await name.fill('');
        await name.blur();
        await expect(form.getByText('Enter a group name.')).toBeVisible();
    }),
    'modal.create-group.friends': recipe(async context => {
        await visitSignedIn(context);
        await clickButton(context.page, /^Create group\b/);
        const form = dialog(context.page, 'New group');
        // GRP-007: the Frequent grid with the friend (B), nothing picked.
        await expect(form.getByRole('group', { name: 'Frequent' })).toBeVisible();
    }),
    'modal.edit-group': recipe(async context => {
        await openGroupWithGroupsList(context.page, groupId(context));
        await clickButton(context.page, 'Edit group');
        await expect(dialog(context.page, 'Edit group')).toBeVisible();
    }),
    'modal.add-expense': recipe(async context => {
        await visitSignedIn(context);
        await clickButton(context.page, 'Add expense');
        await expect(dialog(context.page, 'New expense')).toBeVisible();
    }),
    'modal.add-expense.group': recipe(async context => {
        await openGroupExpenseEditor(context, 'E2E B');
    }),
    'modal.add-expense.split-amounts': recipe(async context => {
        // #1080: the split is edited in the Split sheet; it stays open for the screenshot.
        const editor = await openGroupExpenseEditor(context, LONG_MEMBER);
        const sheet = await openExpenseSplitSheet(editor);
        await sheet.getByRole('radio', { name: 'Amounts' }).click();
    }),
    'modal.add-expense.validation': recipe(async context => {
        // #1025 (KB EXP-064): without an amount the save is dimmed (`aria-disabled`) with a calm
        // hint; a press shows the amount error. The press is forced: Playwright waits for an
        // `aria-disabled` button to be enabled, while a browser delivers the click.
        const editor = await openGroupExpenseEditor(context, 'E2E B');
        const save = editor.getByRole('button', { name: 'Add expense', exact: true });
        await expect(editor.getByText('Enter an amount to add the expense')).toBeVisible();
        await expect(save).toHaveAttribute('aria-disabled', 'true');
        await save.click({ force: true });
        await expect(editor.getByText('Enter an amount greater than zero.')).toBeVisible();
    }),
    'modal.add-expense.more-options': recipe(async context => {
        // KB EXP-075: the short form's More options reveal Category and Date in place.
        const editor = await openGroupExpenseEditor(context, 'E2E B');
        await editor.getByRole('button', { name: /^More options/ }).click();
        await expect(editor.getByRole('button', { name: /^Fewer options/ })).toBeVisible();
    }),
    'modal.add-expense.tip': recipe(async context => {
        // KB USR-117: the tip under Paid by and Split on the first new expenses of the user.
        const editor = await openGroupExpenseEditor(context, 'E2E B');
        await expect(editor.getByText('Who paid and who shares')).toBeVisible();
    }),
    'modal.add-expense.help': recipe(async context => {
        // KB USR-118: the How it works sheet opened from the tip.
        const editor = await openGroupExpenseEditor(context, 'E2E B');
        await editor.getByRole('button', { name: 'How it works', exact: true }).click();
        await expect(dialog(context.page, 'Paid by and Split')).toBeVisible();
    }),
    'modal.add-expense.offline': recipe(async context => {
        await openGroupExpenseEditor(context, 'E2E B');
    }),
    'modal.edit-expense': recipe(async context => {
        await openActivityDetails(context, dinnerRow(context.page));
        await clickDetailsAction(context.page, 'Update');
        await expect(dialog(context.page, 'Edit expense')).toBeVisible();
    }),
    'modal.delete-expense': recipe(async context => {
        await openActivityDetails(context, dinnerRow(context.page));
        await clickDetailsAction(context.page, 'Delete');
        await expect(dialog(context.page, 'Delete entry?')).toBeVisible();
    }),
    'modal.settle-up.choose-debt': recipe(async context => {
        const panel = await openGroupTab(context.page, groupId(context), 'Balances');
        await groupSettleUpOpener(panel).click();
        await expect(dialog(context.page, 'Choose a debt')).toBeVisible();
    }),
    'modal.settle-up.record-payment': recipe(async context => {
        const panel = await openGroupTab(context.page, groupId(context), 'Balances');
        await groupSettleUpOpener(panel).click();
        await dialog(context.page, 'Choose a debt')
            .getByRole('button', { name: new RegExp(escapeRegExp('E2E A')) })
            .click();
        await expect(dialog(context.page, 'Settle up')).toBeVisible();
    }),
    'modal.settle-up.friend': friendMenuDialog('E2E A', 'Settle up', addDirectExpenseWithA),
    // #1036: the InviteSheet (the QR is inline from sm and one tap away on a phone).
    'modal.invite-qr.group': settingsDialog('Invite people'),
    'modal.invite-qr.friend': recipe(async context => {
        await visitSignedIn(context);
        await clickButton(context.page, 'Invite friends');
        await expect(dialog(context.page)).toBeVisible();
    }),
    'modal.remove-friend': friendMenuDialog('E2E B', 'Remove friend'),
    'modal.kick-member': settingsDialog('Kick'),
    'modal.leave-group': settingsDialog('Leave group'),
    'modal.leave-group.owner': settingsDialog('Leave group'),
    // The list's Remove group; from `lg` the form's Delete group (GRP-066).
    'modal.delete-group': settingsDialog(/^(Remove|Delete) group$/),
    'modal.user-avatar': recipe(async context => {
        await visitSignedIn(context);
        await clickButton(context.page, 'Change photo');
        await expect(dialog(context.page, 'Update profile photo')).toBeVisible();
    }),

    'site.home': SITE_ROW,
    'site.home.ru': SITE_ROW,
    'site.privacy': SITE_ROW,
    'site.privacy.ru': SITE_ROW,
    'site.terms': SITE_ROW,
    'site.terms.ru': SITE_ROW,
    'site.use-cases': SITE_ROW,
    'site.use-cases.ru': SITE_ROW,
    'site.compare': SITE_ROW,
    'site.compare.ru': SITE_ROW,
    'site.not-found': SITE_ROW,
    'site.join-friend': SITE_ROW,
    'site.join-friend.invalid': SITE_ROW,
    'site.join-group': SITE_ROW,
    'site.join-group.invalid': SITE_ROW,
};

/**
 * Rows whose page is an infinite feed (useSelfActivity, useGroupDetail, useActivityHistory and the
 * dashboard's activity): their PNG is the phone or desktop window, see {@link Recipe.feed}.
 */
// Rows of those pages that show no feed: they keep the page-height PNG (members list, buttons).
const NOT_FEED_ROWS: ReadonlySet<string> = new Set([
    'group.balances',
    'group.balances.settled',
    'group.settings',
    'group.not-found',
    'group.invalid-id',
    'activity-details.unavailable',
    'activity-details.invalid-id',
]);

export const FEED_ROWS: ReadonlySet<string> = new Set(
    Object.keys(BASE_RECIPES).filter(
        id =>
            /^(?:dashboard|group|activity|activity-details)(?:\.|$)/.test(id) &&
            !NOT_FEED_ROWS.has(id),
    ),
);

export const RECIPES: Readonly<Record<string, Recipe>> = Object.fromEntries(
    Object.entries(BASE_RECIPES).map(([id, entry]) => [
        id,
        FEED_ROWS.has(id) ? { ...entry, feed: true } : entry,
    ]),
);
