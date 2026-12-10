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

/**
 * From `lg` (1280 px, `useIsDesktop`) the group page is the three-pane layout (GRP-064, #1235):
 * its tabs read Expenses, Settlements, Settings, and the balances and members are cards of the
 * supporting pane. Playwright's desktop devices are 1280 wide, the phone ones narrower.
 */
const DESKTOP_MIN_WIDTH = 1280;

/** Whether the page is at the desktop layout (`useIsDesktop`) at its current viewport. */
export const isDesktopLayout = (page: Page): boolean =>
    (page.viewportSize()?.width ?? 0) >= DESKTOP_MIN_WIDTH;

/**
 * Below `lg` these are tabs of the group page; from `lg` they are titled cards of its supporting
 * pane (GroupPane), with the same rows (English and Russian titles).
 */
const PANE_SECTIONS = new Set(['Balances', 'Балансы', 'Members', 'Участники']);

/**
 * Selects a tab of the open group page and returns its panel. From `lg` a section that moved to
 * the supporting pane (Balances, Members) is not a tab: its pane card (a region named by its
 * title) is returned instead, once it is shown, so the callers' assertions run on the same rows.
 */
export const selectGroupTab = async (page: Page, tab: string): Promise<Locator> => {
    if (isDesktopLayout(page) && PANE_SECTIONS.has(tab)) {
        const section = page.getByRole('complementary').getByRole('region', {
            name: tab,
            exact: true,
        });
        await expect(section).toBeVisible();

        return section;
    }
    await page.getByRole('tab', { name: tab }).click();

    return page.getByRole('tabpanel', { name: tab });
};

/** Opens the group page on one of its tabs and returns the tab's panel (see `selectGroupTab`). */
export const openGroupTab = async (page: Page, groupId: string, tab: string): Promise<Locator> => {
    await page.goto(`/group/${groupId}`);

    return selectGroupTab(page, tab);
};

/**
 * The Settle up that opens the group's settle-up flow (Choose a debt, then the payment) for the
 * Balances panel `balances` of a two-member group. Below `lg` it is the Settle up on the member's
 * row of the Balances tab; from `lg` the pane lists the rows without it (#1076), so it is the
 * page header's Settle up (not the compact bar's repeat). Both open the same Choose a debt step.
 */
export const groupSettleUpOpener = (balances: Locator): Locator => {
    const page = balances.page();
    if (!isDesktopLayout(page)) {
        return balances.getByRole('button', { name: 'Settle up' });
    }

    return page
        .getByRole('button', { name: 'Settle up', exact: true })
        .and(page.locator(':not([data-testid="group-compact-bar"] *):not(aside *)'));
};

/**
 * The settled status of a member in the Balances panel `balances` (BAL-023). Below `lg` it is the
 * row's `Settled` badge, in place of the settle button; the pane rows (from `lg`) carry no action,
 * so there it is the row's own balance line, "Settled up".
 */
export const settledStatus = (balances: Locator): Locator =>
    isDesktopLayout(balances.page())
        ? balances.getByText('Settled up', { exact: true })
        : balances.getByText('Settled', { exact: true });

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

interface SettlementRow {
    /** Who paid: `You` or a display name. */
    payer: string;
    /** Who was paid (a display name). */
    payee: string;
    /** The amount in USD as shown, e.g. `7.5`. */
    amount: string;
    /** Whether the viewer is the payer (the row's word reads `you paid`, else `payment`). */
    isViewerPayer: boolean;
}

/**
 * Asserts the open activity feed lists the settlement. Below `lg` the settlement card reads
 * `<payer> paid <amount> USD`; from `lg` (DSH-030, #1235) the row's title is `<payer> paid
 * <payee>` and the amount sits on the right with its word (`you paid` or `payment`) under it.
 */
export const expectSettlementInFeed = async (
    page: Page,
    { payer, payee, amount, isViewerPayer }: SettlementRow,
): Promise<void> => {
    const paid = `${payer} paid`;

    if (!isDesktopLayout(page)) {
        await expect(page.getByText(new RegExp(`^${escapeRegExp(paid)}\\b`))).toHaveText(
            exactBalance(paid, amount),
        );
        return;
    }

    const title = `${paid} ${payee}`;
    // Not anchored: on the Activity page the actor avatar may name the row first ("Performed by").
    const row = page.getByRole('link', { name: new RegExp(escapeRegExp(title)) });
    const word = isViewerPayer ? 'you paid' : 'payment';

    await expect(row.getByText(title, { exact: true })).toBeVisible();
    // The trailing amount and its word (RowAmount): exactly this amount, nothing more.
    await expect(row.locator('[data-tone]')).toHaveText(
        new RegExp(`^${escapeRegExp(amount)}\\s+USD\\s*${escapeRegExp(word)}$`),
    );
};

/** Asserts the Balances panel shows no debt with the other member. */
export const expectSettledUp = async (balances: Locator, otherMember: string): Promise<void> => {
    await expect(balances.getByText(otherMember)).toBeVisible();
    // BAL-023: a settled member shows a `Settled` status, not a (disabled) settle button.
    await expect(settledStatus(balances)).toBeVisible();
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

/**
 * The Settings interface-language control showing `language`, at this viewport: below `lg` the
 * picker row named by its label and the language (#1008), which opens the Combobox sheet; from
 * `lg` the desktop form's select (#1235), named by its label, which shows the language and opens
 * its listbox in place. Either way the languages are listbox options.
 */
export const languageControl = (page: Page, label: string, language: string): Locator =>
    page
        .getByRole('button', { name: `${label} ${language}`, exact: true })
        .or(page.getByRole('combobox', { name: label, exact: true }).filter({ hasText: language }));

/**
 * Settings' sign-out of this device at this viewport: the phone row "Sign out on this device"
 * (named with its description, #1008) or the desktop pane's "Sign out" button (#1235).
 */
export const signOutControl = (page: Page): Locator =>
    page
        .getByRole('button', { name: /^Sign out on this device/ })
        .or(page.getByRole('button', { name: 'Sign out', exact: true }));
