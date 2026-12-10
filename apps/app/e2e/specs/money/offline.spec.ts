// Money-critical flows (#667): going offline, on every profile. With the production flags no change
// can wait offline and sync later: offline writes are behind VITE_FEATURE_OFFLINE_WRITES (off), and
// the ledger, group and user writes are refused while offline (hooks/useLedgerMutations.ts,
// useGroupMutations.ts, useUserMutations.ts). So the first group checks the banner and the saved
// data it promises (the in-memory query cache of the open page) and that an expense cannot be saved
// offline (KB NET-007, flag off). `context.setOffline` works in all engines.
// The second group (#1274) runs the same code with the flag on, on a second Vite dev server
// (playwright.config.ts, `resolveOfflineWritesOrigin`): an expense created, edited or deleted
// offline waits in the outbox and is sent once after the reconnect, a write the server refuses is
// shown and can be discarded, and settle-up and leaving the group stay online-only (NET-006).
// Service workers are allowed only in Chromium (a Vercel Preview target registers one; the Vite dev
// server does not): Playwright supports network control of service workers only in Chromium, so in
// Firefox and WebKit they stay blocked and the worker's offline cache is not covered there (#735).
import type { BrowserContext, Locator, Page, Request, Response } from '@playwright/test';

import {
    readE2eEnvironment,
    resolveE2eTarget,
    resolveOfflineWritesOrigin,
} from '../../support/config';
import { expect, test } from '../../support/fixtures';
import type { ProvisionedUser, ProvisioningClient } from '../../support/provisioning';
import {
    exactBalance,
    expectBalance,
    expectSettledUp,
    groupSettleUpOpener,
    openGroupTab,
    openGroupWithGroupsList,
    reloadAndReadGroup,
    selectGroupTab,
    uniqueSuffix,
    visibleAddExpenseOpener,
    visibleOne,
} from '../../support/ui';

const target = resolveE2eTarget(readE2eEnvironment());
// The second dev server with offline writes on, only for the local dev server target (#1274).
const offlineWritesOrigin = resolveOfflineWritesOrigin(target);

const ONLINE_REQUIRED = 'An internet connection is required';
const SAVED_OFFLINE = 'Saved, we will send it when the network is back';

// The Vite dev server's HMR socket (`ws://<origin>/?token=…`). It is answered by an idle mock, so
// going offline does not close it and the HMR client does not reload the page on the reconnect: the
// page keeps its state, as an installed app's would. A Preview has no such socket.
const isViteHmrSocket = (url: URL): boolean =>
    url.pathname === '/' && url.searchParams.has('token');

const keepPageOnReconnect = (context: BrowserContext): Promise<void> =>
    context.routeWebSocket(isViteHmrSocket, () => undefined);

interface LedgerWrite {
    method: string;
    path: string;
    /** The client entry id of a create (`id` in the body, spec 03 §2.7), else null. */
    clientEntryId: string | null;
    /** `X-Client-Op-Id` of an outbox edit or delete (a resend carries the same), else null. */
    opId: string | null;
}

const readClientEntryId = (request: Request): string | null => {
    const body: unknown = request.postDataJSON();

    if (typeof body !== 'object' || body === null || !('id' in body)) {
        return null;
    }

    return typeof body.id === 'string' ? body.id : null;
};

/** Every ledger write the context sends (requests, also those a route answers), in order. */
const recordLedgerWrites = (context: BrowserContext): LedgerWrite[] => {
    const writes: LedgerWrite[] = [];

    context.on('request', request => {
        const { pathname } = new URL(request.url());

        if (request.method() === 'GET' || !pathname.startsWith('/api/ledger/entries')) {
            return;
        }
        writes.push({
            method: request.method(),
            path: pathname,
            clientEntryId: readClientEntryId(request),
            opId: request.headers()['x-client-op-id'] ?? null,
        });
    });

    return writes;
};
// https://github.com/ChipIn-one/chipin-frontend/issues/735: service workers in Firefox and WebKit.
test.use({
    serviceWorkers: async ({ browserName }, provide) => {
        await provide(browserName === 'chromium' ? 'allow' : 'block');
    },
});

test.describe('offline', () => {
    test('going offline shows the banner over the saved balance, and reconnecting hides it', async ({
        provisioning,
        signIn,
    }) => {
        const payer = await provisioning.register('E2E Payer');
        const friend = await provisioning.register('E2E Friend');
        await provisioning.makeFriends(payer, friend);
        const groupId = await provisioning.createGroup(payer, `E2E Group ${uniqueSuffix()}`, [
            friend,
        ]);
        await provisioning.addEqualGroupExpense({
            groupId,
            payer,
            participants: [payer, friend],
            amount: 30,
            description: `E2E lunch ${uniqueSuffix()}`,
        });

        const page = await signIn(payer);
        const balances = await openGroupTab(page, groupId, 'Balances');
        await expectBalance(balances, friend.displayName, 'You are owed', '15');

        const banner = page
            .getByRole('status')
            .filter({ hasText: 'No network. Saved data is shown' });
        await expect(banner).toHaveCount(0);

        await page.context().setOffline(true);
        await expect(banner).toBeVisible();
        await expect(banner.getByRole('button', { name: 'Retry' })).toBeVisible();
        await expectBalance(balances, friend.displayName, 'You are owed', '15');

        await page.context().setOffline(false);
        await expect(banner).toHaveCount(0);
        // On the Vite dev server the HMR client may reload the page once it reconnects, which
        // resets the tab to Expenses: the tab is selected again, retried while a reload happens.
        await expect(async () => {
            const after = await selectGroupTab(page, 'Balances');
            await expect(after.getByText(/^You are owed\b/)).toHaveText(
                exactBalance('You are owed', '15'),
                { timeout: 2_000 },
            );
        }).toPass({ timeout: 15_000 });
    });

    test('NET-007 with offline writes off an expense cannot be saved offline, and the form keeps it', async ({
        provisioning,
        signIn,
    }) => {
        // The dev server of this commit has the flag off, as production; a given target (a
        // Preview) is built with the flag of its own environment.
        test.skip(target.kind !== 'local-dev-server', 'Needs a target with offline writes off');
        const payer = await provisioning.register('E2E Payer');
        const friend = await provisioning.register('E2E Friend');
        await provisioning.makeFriends(payer, friend);
        const groupId = await provisioning.createGroup(payer, `E2E Group ${uniqueSuffix()}`, [
            friend,
        ]);
        const description = `E2E offline lunch ${uniqueSuffix()}`;

        const page = await signIn(payer);
        const writes = recordLedgerWrites(page.context());
        await keepPageOnReconnect(page.context());
        await openGroupWithGroupsList(page, groupId);
        await (await visibleAddExpenseOpener(page)).click();
        const dialog = page.getByRole('dialog', { name: 'New expense' });
        const amount = dialog.getByRole('textbox', { name: 'Amount', exact: true });
        const descriptionField = dialog.getByRole('textbox', { name: 'Description', exact: true });
        await amount.fill('20');
        await descriptionField.fill(description);
        const submit = dialog.getByRole('button', { name: 'Add expense', exact: true });
        await expect(submit).toBeEnabled();

        await page.context().setOffline(true);
        // KB NET-007, flag off: the save is disabled with the reason; a press does nothing.
        await expect(submit).toBeDisabled();
        await expect(
            visibleOne(page.locator('[data-online-only="expense.save"]')),
        ).toHaveAccessibleDescription(ONLINE_REQUIRED);
        await submit.click({ force: true });
        await expect(dialog).toBeVisible();
        await expect(page.getByRole('button', { name: /^Unsent:/ })).toHaveCount(0);

        // Back online the form is still open with what was typed: nothing was dropped or sent.
        await page.context().setOffline(false);
        await expect(submit).toBeEnabled();
        await expect(amount).toHaveValue(/^20(\.0+)?$/);
        await expect(descriptionField).toHaveValue(description);
        expect(writes).toEqual([]);
    });
});

// Spec 03 §2.7: offline writes need the backend capabilities `ledger.clientEntryId`,
// `ledger.entryVersion` and `client.minVersion` on `GET /health`. The staging API lists only the
// first two while its client version gate (`MIN_CLIENT_VERSION`, BE-03-5) is off, so this suite
// adds the third to the real answer: the version gate is not under test here.
const VERSION_GATE_CAPABILITY = 'client.minVersion';

const withVersionGate = (health: unknown): unknown => {
    if (typeof health !== 'object' || health === null) {
        return health;
    }
    const listed =
        'capabilities' in health && Array.isArray(health.capabilities)
            ? health.capabilities.filter((name): name is string => typeof name === 'string')
            : [];

    return {
        ...health,
        capabilities: listed.includes(VERSION_GATE_CAPABILITY)
            ? listed
            : [...listed, VERSION_GATE_CAPABILITY],
    };
};

const isHealthPath = (url: URL): boolean => url.pathname === '/api/health';

/** The backend capabilities read (`GET /health`) as the route answered it. */
const isHealthRead = (response: Response): boolean =>
    response.request().method() === 'GET' && isHealthPath(new URL(response.url()));

interface OfflineNetwork {
    goOffline: () => Promise<void>;
    goOnline: () => Promise<void>;
}

/**
 * Sets the context up for offline writes: the HMR socket kept (`keepPageOnReconnect`) and the
 * version gate capability added to `/health`. While the network is off the route refuses the
 * request, as the network would (the route's own fetch is not subject to `setOffline`).
 */
const prepareOfflineWrites = async (context: BrowserContext): Promise<OfflineNetwork> => {
    let isOffline = false;

    await keepPageOnReconnect(context);
    await context.route(isHealthPath, async route => {
        if (isOffline) {
            await route.abort('internetdisconnected');
            return;
        }
        const response = await route.fetch();

        if (!response.ok()) {
            await route.fulfill({ response });
            return;
        }
        const health: unknown = await response.json();
        await route.fulfill({ response, json: withVersionGate(health) });
    });

    return {
        goOffline: async () => {
            isOffline = true;
            await context.setOffline(true);
        },
        goOnline: async () => {
            isOffline = false;
            await context.setOffline(false);
        },
    };
};

/** The badge of the unsent operations (`OutboxControls`), which opens `OutboxSheet`. */
const unsentBadge = (page: Page): Locator =>
    page.getByRole('button', { name: /^Unsent: \d+/ }).filter({ visible: true });

/** Opens `OutboxSheet` from the badge and returns it. */
const openOutboxSheet = async (page: Page): Promise<Locator> => {
    await unsentBadge(page).click();
    const sheet = page.getByRole('dialog', { name: 'Not synced yet' });
    await expect(sheet).toBeVisible();

    return sheet;
};

const closeOutboxSheet = async (sheet: Locator): Promise<void> => {
    await sheet.page().keyboard.press('Escape');
    await expect(sheet).toBeHidden();
};

/** Waits until the outbox is empty again: the badge is gone once the drain has sent it all. */
const expectDrained = async (page: Page): Promise<void> => {
    await expect(unsentBadge(page)).toHaveCount(0, { timeout: 30_000 });
};

interface ExpenseSetup {
    payer: ProvisionedUser;
    participant: ProvisionedUser;
    groupId: string;
    description: string;
}

/** The payer paid 30 USD split equally with the participant: the participant owes 15 USD. */
const arrangeExpense = async (provisioning: ProvisioningClient): Promise<ExpenseSetup> => {
    const payer = await provisioning.register('E2E Payer');
    const participant = await provisioning.register('E2E Participant');
    await provisioning.makeFriends(payer, participant);
    const groupId = await provisioning.createGroup(payer, `E2E Group ${uniqueSuffix()}`, [
        participant,
    ]);
    const description = `E2E taxi ${uniqueSuffix()}`;
    await provisioning.addEqualGroupExpense({
        groupId,
        payer,
        participants: [payer, participant],
        amount: 30,
        description,
    });

    return { payer, participant, groupId, description };
};

/**
 * Online, from the open group page: opens the new expense form and fills it. The form reads the
 * backend capabilities when it opens (spec 03 §2.7), so it is opened while the network is there.
 */
const fillNewExpense = async (
    page: Page,
    amount: string,
    description: string,
): Promise<Locator> => {
    const capabilitiesRead = page.waitForResponse(isHealthRead);
    await (await visibleAddExpenseOpener(page)).click();
    await capabilitiesRead;
    const dialog = page.getByRole('dialog', { name: 'New expense' });
    await dialog.getByRole('textbox', { name: 'Amount', exact: true }).fill(amount);
    await dialog.getByRole('textbox', { name: 'Description', exact: true }).fill(description);

    return dialog;
};

/** Saves the open expense form offline: it closes, saved on this device only. */
const saveOffline = async (dialog: Locator, name: 'Add expense' | 'Save'): Promise<void> => {
    const save = dialog.getByRole('button', { name, exact: true });
    // KB NET-007, flag on: the save stays enabled offline while the outbox can take it.
    await expect(save).toBeEnabled();
    await save.click();
    await expect(dialog).toBeHidden();
    await expect(dialog.page().getByText(SAVED_OFFLINE)).toBeVisible();
};

/** A ledger entry read (`GET /ledger/entries/{id}`). */
const isLedgerEntryRead = (response: Response): boolean =>
    response.request().method() === 'GET' &&
    /^\/api\/ledger\/entries\/[^/]+$/.test(new URL(response.url()).pathname) &&
    response.ok();

/**
 * Online, from the open group page: opens the expense's history. With offline writes available
 * the history reads its entry (`ledger.entry(id)`, 03-16a); only a cached expense can be edited or
 * deleted offline (spec 03 §2.1), so this waits for that read.
 */
const openExpenseHistory = async (page: Page, description: string): Promise<void> => {
    const expenses = await selectGroupTab(page, 'Expenses');
    const entryRead = page.waitForResponse(isLedgerEntryRead);
    await expenses.getByRole('link').filter({ hasText: description }).click();
    await entryRead;
};

/**
 * The expense history's action button. On a narrow screen the details (with the actions) sit in a
 * collapsed disclosure: it is opened first.
 */
const expenseAction = async (
    page: Page,
    description: string,
    action: 'Update' | 'Delete',
): Promise<Locator> => {
    const button = page.getByRole('button', { name: action, exact: true });
    const collapsedDetails = page.locator('summary').filter({ hasText: description });
    // The wide layout shows the button, the narrow one the summary; the other copy is not displayed.
    await expect(visibleOne(button.or(collapsedDetails))).toBeVisible();
    if ((await button.filter({ visible: true }).count()) === 0) {
        await visibleOne(collapsedDetails).click();
    }

    return visibleOne(button);
};

/** Back from the expense history to the group page, read again from the server, on its tab. */
const backToGroupTab = async (page: Page, groupId: string, tab: string): Promise<Locator> => {
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/group/${groupId}$`));
    await reloadAndReadGroup(page, groupId);

    return selectGroupTab(page, tab);
};

/**
 * KB NET-006: with offline writes on, settle-up and the group's own actions are still disabled
 * offline, with the reason. The Settings tab must have been opened online once (the dev server
 * serves no module offline).
 */
const expectOnlineOnlyBlocked = async (page: Page): Promise<void> => {
    const balances = await selectGroupTab(page, 'Balances');
    await expect(groupSettleUpOpener(balances)).toBeDisabled();
    await expect(
        visibleOne(page.locator('[data-online-only="settleUp"]')),
    ).toHaveAccessibleDescription(ONLINE_REQUIRED);

    const settings = await selectGroupTab(page, 'Settings');
    const leave = visibleOne(settings.locator('[data-online-only="group.leave"]'));
    await expect(leave.getByRole('button')).toBeDisabled();
    await expect(leave).toHaveAccessibleDescription(ONLINE_REQUIRED);
    await selectGroupTab(page, 'Expenses');
};

test.describe('NET-007 offline expense writes (VITE_FEATURE_OFFLINE_WRITES on)', () => {
    test.skip(
        offlineWritesOrigin === null,
        'Needs the local dev server with offline writes on (playwright.config.ts); a given target has its own flag',
    );
    test.use({ baseURL: offlineWritesOrigin ?? undefined });

    test('NET-007 NET-006 an expense added offline waits on the device and is sent once after the reconnect, while settle-up stays online-only', async ({
        provisioning,
        signIn,
    }) => {
        const {
            payer,
            participant,
            groupId,
            description: arranged,
        } = await arrangeExpense(provisioning);
        const description = `E2E offline dinner ${uniqueSuffix()}`;

        const page = await signIn(payer);
        const network = await prepareOfflineWrites(page.context());
        const writes = recordLedgerWrites(page.context());
        await openGroupWithGroupsList(page, groupId);
        // The tab's content is loaded online (the dev server serves no module offline).
        await selectGroupTab(page, 'Settings');
        await selectGroupTab(page, 'Expenses');
        const dialog = await fillNewExpense(page, '20', description);

        await network.goOffline();
        await saveOffline(dialog, 'Add expense');
        await expect(unsentBadge(page)).toContainText('Unsent: 1');
        // Saved on this device only: nothing was sent.
        expect(writes).toEqual([]);
        const sheet = await openOutboxSheet(page);
        const row = sheet.getByRole('listitem').filter({ hasText: description });
        await expect(row).toContainText('Waiting');
        await expect(row).toContainText('Sends by itself');
        await closeOutboxSheet(sheet);
        await expectOnlineOnlyBlocked(page);

        await network.goOnline();
        await expectDrained(page);
        // One create, sent once, with its client entry id (a resend would carry the same id).
        expect(writes).toEqual([
            expect.objectContaining({
                method: 'POST',
                path: '/api/ledger/entries',
                clientEntryId: expect.any(String),
            }),
        ]);

        await reloadAndReadGroup(page, groupId);
        const expenses = await selectGroupTab(page, 'Expenses');
        await expect(expenses.getByText(arranged)).toBeVisible();
        await expect(expenses.getByText(description)).toHaveCount(1);
        const balances = await selectGroupTab(page, 'Balances');
        await expectBalance(balances, participant.displayName, 'You are owed', '25');
        expect(writes).toHaveLength(1);

        const participantPage = await signIn(participant);
        const participantBalances = await openGroupTab(participantPage, groupId, 'Balances');
        await expectBalance(participantBalances, payer.displayName, 'You owe', '25');
    });

    test('NET-007 an expense edited offline is sent once after the reconnect', async ({
        provisioning,
        signIn,
    }) => {
        const { payer, participant, groupId, description } = await arrangeExpense(provisioning);

        const page = await signIn(payer);
        const network = await prepareOfflineWrites(page.context());
        const writes = recordLedgerWrites(page.context());
        await openGroupWithGroupsList(page, groupId);
        await openExpenseHistory(page, description);
        // The editor is opened online (the dev server serves no module offline), then the network
        // goes while it is open.
        await (await expenseAction(page, description, 'Update')).click();
        const dialog = page.getByRole('dialog', { name: 'Edit expense' });
        await expect(dialog).toBeVisible();

        await network.goOffline();
        const amount = dialog.getByPlaceholder('0.00');
        await expect(amount).toHaveValue(/^30(\.0+)?$/);
        await amount.fill('50');
        await saveOffline(dialog, 'Save');
        await expect(unsentBadge(page)).toContainText('Unsent: 1');
        expect(writes).toEqual([]);

        await network.goOnline();
        await expectDrained(page);
        expect(writes).toEqual([
            expect.objectContaining({
                method: 'PATCH',
                path: expect.stringMatching(/^\/api\/ledger\/entries\/[^/]+$/),
                opId: expect.any(String),
            }),
        ]);

        const balances = await backToGroupTab(page, groupId, 'Balances');
        await expectBalance(balances, participant.displayName, 'You are owed', '25');
        expect(writes).toHaveLength(1);
    });

    test('NET-007 an expense deleted offline is sent once after the reconnect', async ({
        provisioning,
        signIn,
    }) => {
        const { payer, participant, groupId, description } = await arrangeExpense(provisioning);

        const page = await signIn(payer);
        const network = await prepareOfflineWrites(page.context());
        const writes = recordLedgerWrites(page.context());
        await openGroupWithGroupsList(page, groupId);
        await openExpenseHistory(page, description);
        const remove = await expenseAction(page, description, 'Delete');

        await network.goOffline();
        // KB NET-007, flag on: the delete of a cached expense stays enabled offline.
        await expect(remove).toBeEnabled();
        await remove.click();
        const confirm = page.getByRole('alertdialog', { name: 'Delete entry?' });
        await confirm.getByRole('button', { name: 'Delete entry' }).click();
        await expect(confirm).toBeHidden();
        await expect(page.getByText(SAVED_OFFLINE)).toBeVisible();
        await expect(unsentBadge(page)).toContainText('Unsent: 1');
        // A queued delete is the entry's last word: no edit meanwhile (03-16a A N5).
        await expect(await expenseAction(page, description, 'Update')).toBeDisabled();
        expect(writes).toEqual([]);

        await network.goOnline();
        await expectDrained(page);
        expect(writes).toEqual([
            expect.objectContaining({
                method: 'DELETE',
                path: expect.stringMatching(/^\/api\/ledger\/entries\/[^/]+$/),
                opId: expect.any(String),
            }),
        ]);

        const balances = await backToGroupTab(page, groupId, 'Balances');
        await expectSettledUp(balances, participant.displayName);
        expect(writes).toHaveLength(1);
    });

    test('NET-009 a write the server refuses after the reconnect is shown as not sent and can be discarded', async ({
        provisioning,
        signIn,
    }) => {
        const { payer, participant, groupId } = await arrangeExpense(provisioning);
        const description = `E2E refused dinner ${uniqueSuffix()}`;

        const page = await signIn(payer);
        const network = await prepareOfflineWrites(page.context());
        const writes = recordLedgerWrites(page.context());
        await openGroupWithGroupsList(page, groupId);
        const dialog = await fillNewExpense(page, '20', description);

        await network.goOffline();
        await saveOffline(dialog, 'Add expense');
        await expect(unsentBadge(page)).toContainText('Unsent: 1');

        // The server refuses the create (400, as for data it rejects): a final failure, kept on
        // the device for the user, never sent again by itself.
        const isCreate = (url: URL): boolean => url.pathname === '/api/ledger/entries';
        await page.context().route(isCreate, route =>
            route.request().method() === 'POST'
                ? route.fulfill({
                      status: 400,
                      json: { code: 'VALIDATION.INVALID', message: 'Refused by the e2e test' },
                  })
                : route.continue(),
        );
        await network.goOnline();
        let sheet = await openOutboxSheet(page);
        const notSentRow = sheet.getByRole('listitem').filter({ hasText: description });
        await expect(notSentRow).toContainText('Not sent', { timeout: 30_000 });
        await expect(notSentRow).toContainText('The server rejected the data');
        // A refused write still counts as unsent (the badge counts pending and failed operations).
        // The open sheet is modal and hides the badge from the accessibility tree: read it closed.
        await closeOutboxSheet(sheet);
        await expect(unsentBadge(page)).toContainText('Unsent: 1');

        sheet = await openOutboxSheet(page);
        const row = sheet.getByRole('listitem').filter({ hasText: description });
        await expect(row).toContainText('Not sent');

        await row.getByRole('button', { name: `Discard: ${description}`, exact: true }).click();
        const confirm = page.getByRole('alertdialog', { name: 'Cancel this operation?' });
        await confirm.getByRole('button', { name: 'Discard', exact: true }).click();
        await expect(confirm).toBeHidden();
        await expect(row).toHaveCount(0);
        await expect(sheet.getByText('Nothing waits to be sent')).toBeVisible();
        await closeOutboxSheet(sheet);
        await expectDrained(page);
        await page.context().unroute(isCreate);

        // Sent once, refused, discarded: nothing reached the ledger.
        expect(writes.map(write => write.method)).toEqual(['POST']);
        await reloadAndReadGroup(page, groupId);
        const expenses = await selectGroupTab(page, 'Expenses');
        await expect(expenses.getByText(description)).toHaveCount(0);
        const balances = await selectGroupTab(page, 'Balances');
        await expectBalance(balances, participant.displayName, 'You are owed', '15');
        expect(writes).toHaveLength(1);
    });
});
