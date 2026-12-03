// UI helpers of the e2e specs (docs/e2e-tests.md). They avoid layout assumptions: a control that
// exists once per layout (desktop sidebar, mobile bar, header) is taken from the visible ones.
import { expect, type Locator, type Page, type Response } from '@playwright/test';

/** Every name is unique per test, so a leftover of another run can never match. */
export const uniqueSuffix = (): string => crypto.randomUUID().slice(0, 8);

/** `text` as a literal inside a RegExp: display names and labels may hold regex characters. */
export const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The whole balance line, e.g. "You are owed 7.5 USD" (basics/balance-text BalanceText), and nothing
 * more: a wrong amount, an extra currency or a missing one fails it.
 */
export const exactBalance = (label: string, amount: string, currency = 'USD'): RegExp =>
    new RegExp(`^${escapeRegExp(label)}\\s+${escapeRegExp(amount)}\\s+${currency}$`);

/**
 * Not the empty Expenses list's own "Add expense" (inside its tab panel) and not the group page's
 * sticky compact bar, which repeats the header's actions once the cover has scrolled away (#1112).
 */
const OUTSIDE_LIST_AND_COMPACT_BAR =
    ':not([role="tabpanel"] *):not([data-testid="group-compact-bar"] *)';

/**
 * The layout's control that opens the expense editor at this viewport. In a group of two or more
 * without an expense the phone shows the pinned "Add the first expense" (#1180) and hides the FAB;
 * elsewhere it is "Add expense" (FAB or page header). The empty list's own Add expense and the
 * compact bar's repeat are left out, so one layout opener is shown: take it with
 * `visibleAddExpenseOpener`.
 */
export const addExpenseOpener = (page: Page): Locator =>
    page
        .getByRole('button', { name: /^Add (the first )?expense$/ })
        .and(page.locator(OUTSIDE_LIST_AND_COMPACT_BAR));

/** The one layout opener of the expense editor shown at this viewport (`addExpenseOpener`). */
export const visibleAddExpenseOpener = async (page: Page): Promise<Locator> => {
    const opener = addExpenseOpener(page).filter({ visible: true });
    await expect(opener).toHaveCount(1);

    return opener;
};

/**
 * After a group's first expense is saved from the page while it showed the Get started guide
 * (#1180, board g), the "You're all set" sheet opens and the page under it is inert: close it with
 * Done. Call it only after the first expense of such a group; it waits for the sheet.
 */
export const closeFirstExpenseDone = async (page: Page): Promise<void> => {
    const done = page.getByRole('dialog', { name: "You're all set" });
    await expect(done).toBeVisible();
    await done.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(done).toBeHidden();
};

/** The one control of several layout variants that is shown at this viewport. */
export const visibleOne = (locator: Locator): Locator => locator.filter({ visible: true }).first();

/** The groups list read at session start (`GET /groups`), which the expense editor takes its groups from. */
const isGroupsListRead = (response: Response): boolean =>
    response.request().method() === 'GET' && new URL(response.url()).pathname === '/api/groups';

/**
 * Opens `path` and resolves once the groups list has loaded. That list is read only after the
 * session is restored on the user's own query client, so it also marks the end of the restore.
 */
export const gotoAfterGroupsList = async (page: Page, path: string): Promise<void> => {
    const groupsList = page.waitForResponse(isGroupsListRead);
    await page.goto(path);
    const response = await groupsList;
    // The body is read into the query cache only after it has arrived in full.
    await response.finished();

    expect(response.ok(), 'GET /groups status').toBe(true);
};

/** The group detail read (`GET /groups/{id}`), which carries the members' balances. */
const isGroupDetailRead =
    (groupId: string) =>
    (response: Response): boolean =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === `/api/groups/${groupId}`;

/**
 * Reloads the group page right after a money write, without waiting for the persisted cache, and
 * resolves once the group detail has been read again from the server (#724): a restored group from
 * before the write shows first and must not count as fresh.
 */
export const reloadAndReadGroup = async (page: Page, groupId: string): Promise<void> => {
    const [response] = await Promise.all([
        page.waitForResponse(isGroupDetailRead(groupId)),
        page.reload(),
    ]);
    // The body is read into the query cache only after it has arrived in full.
    await response.finished();

    expect(response.ok(), 'GET /groups/{id} status').toBe(true);
};

/**
 * Opens the group page and resolves once the groups list has loaded. The expense editor (create and
 * edit) reads its groups when it opens; opened before this list, it has no group (#718).
 */
export const openGroupWithGroupsList = (page: Page, groupId: string): Promise<void> =>
    gotoAfterGroupsList(page, `/group/${groupId}`);

/**
 * Opens the Split sheet from the "Split" row of the open expense editor (#1080) and returns it. The
 * sheet is portaled outside the editor's dialog, so it is found on the page.
 */
export const openExpenseSplitSheet = async (dialog: Locator): Promise<Locator> => {
    await dialog.getByRole('button', { name: /^Split .+, \d+$/ }).click();
    const sheet = dialog.page().getByRole('dialog', { name: 'Split', exact: true });
    await expect(sheet).toBeVisible();

    return sheet;
};

/** Presses Done in the Split sheet: the edits stay and the expense editor is in front again. */
export const closeExpenseSplitSheet = async (sheet: Locator): Promise<void> => {
    await sheet.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(sheet).toBeHidden();
};

/**
 * Add mode on a group page: asserts the open expense editor lists `member` as a split row, in the
 * Split sheet (#1080), then presses Done so the caller goes on in the form. The rows come from the
 * selected group's members; opened before the groups list, the editor has no group and no rows
 * (#718), so this fails before any field is filled.
 */
export const expectExpenseDialogMembers = async (
    dialog: Locator,
    member: string,
): Promise<void> => {
    const sheet = await openExpenseSplitSheet(dialog);
    await expect(sheet.locator('label').filter({ hasText: member })).toBeVisible();
    await closeExpenseSplitSheet(sheet);
};

/**
 * Edit mode: the scope line names the group ("Group expense: <name>"). It shows the edit context,
 * not that the groups list was loaded (it does not prove #718).
 */
export const expectExpenseDialogGroup = async (
    dialog: Locator,
    groupName: string,
): Promise<void> => {
    await expect(dialog.getByText(groupName).first()).toBeVisible();
};

/** Selects a tab of the open group page and returns its panel. */
export const selectGroupTab = async (page: Page, tab: string): Promise<Locator> => {
    await page.getByRole('tab', { name: tab }).click();

    return page.getByRole('tabpanel', { name: tab });
};

/** Opens the group page on one of its tabs and returns the tab's panel. */
export const openGroupTab = async (page: Page, groupId: string, tab: string): Promise<Locator> => {
    await page.goto(`/group/${groupId}`);

    return selectGroupTab(page, tab);
};

/**
 * Asserts the Balances panel of a two-member group: the other member is listed and the current
 * user's balance line reads exactly `label amount USD`.
 */
export const expectBalance = async (
    balances: Locator,
    otherMember: string,
    label: 'You are owed' | 'You owe',
    amount: string,
): Promise<void> => {
    await expect(balances.getByText(otherMember)).toBeVisible();
    await expect(balances.getByText(new RegExp(`^${escapeRegExp(label)}\\b`))).toHaveText(
        exactBalance(label, amount),
    );
};

/** Asserts the Balances panel shows no debt with the other member. */
export const expectSettledUp = async (balances: Locator, otherMember: string): Promise<void> => {
    await expect(balances.getByText(otherMember)).toBeVisible();
    // BAL-023: a settled member shows a `Settled` status badge, not a (disabled) settle button.
    await expect(balances.getByText('Settled', { exact: true })).toBeVisible();
    await expect(balances.getByRole('button', { name: 'Settle up' })).toHaveCount(0);
    await expect(balances.getByText(/^You (owe|are owed)\b/)).toHaveCount(0);
};

/** The settings write (entities/users/api/mutations.ts: `PATCH /users/self`). */
const isSelfSettingsWrite = (response: Response): boolean =>
    response.request().method() === 'PATCH' &&
    new URL(response.url()).pathname === '/api/users/self';

/** Clicks and waits until the settings write it causes has succeeded on the server. */
export const clickAndSaveSettings = async (
    page: Page,
    click: () => Promise<void>,
): Promise<void> => {
    const [response] = await Promise.all([page.waitForResponse(isSelfSettingsWrite), click()]);

    expect(response.status(), 'PATCH /users/self status').toBeLessThan(300);
};
