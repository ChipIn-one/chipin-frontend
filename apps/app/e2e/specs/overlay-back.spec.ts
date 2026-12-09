// System Back closes the topmost overlay (#1100, OVL-001..004). `page.goBack()` is the browser's
// Back, which is what the Android Back button or gesture and the iOS edge swipe do in the PWA; it
// runs on every profile of playwright.config.ts, the phone layouts (pixel, iphone) included.
import type { Page } from '@playwright/test';

import { expect, test } from '../support/fixtures';
import type { ProvisioningClient } from '../support/provisioning';
import {
    escapeRegExp,
    groupSettleUpOpener,
    openExpenseSplitSheet,
    openGroupTab,
    openGroupWithGroupsList,
    uniqueSuffix,
    visibleOne,
} from '../support/ui';

/** A group of two friends where the friend paid 30 USD split equally: the payer owes 15. */
const arrangeGroup = async (provisioning: ProvisioningClient) => {
    const payer = await provisioning.register('E2E Payer');
    const friend = await provisioning.register('E2E Friend');
    await provisioning.makeFriends(payer, friend);
    const groupId = await provisioning.createGroup(payer, `E2E Group ${uniqueSuffix()}`, [friend]);
    await provisioning.addEqualGroupExpense({
        groupId,
        payer: friend,
        participants: [friend, payer],
        amount: 30,
        description: `E2E dinner ${uniqueSuffix()}`,
    });

    return { payer, friend, groupId };
};

/** Opens the expense editor with the button of the layout shown at this viewport. */
const openNewExpense = async (page: Page) => {
    await visibleOne(page.getByRole('button', { name: 'Add expense', exact: true })).click();
    const dialog = page.getByRole('dialog', { name: 'New expense' });
    await expect(dialog).toBeVisible();

    return dialog;
};

test.describe('OVL system Back on overlays', () => {
    test('OVL-001 OVL-004 Back closes only the topmost overlay and keeps the page and URL', async ({
        provisioning,
        signIn,
    }) => {
        const { payer, groupId } = await arrangeGroup(provisioning);
        const page = await signIn(payer);
        // The final Back must have an entry to return to. Firefox replaces the tab's initial
        // about:blank on the first navigation, which would leave the group page first in history
        // so Back could not leave it; an explicit about:blank is a real entry in all engines (#1170).
        await page.goto('about:blank');
        await openGroupWithGroupsList(page, groupId);
        const pageUrl = page.url();
        // A spacer above the app makes the page scroll on every profile; scrolled to the app's top,
        // the opener stays in view (a click would scroll it into view otherwise). Back must keep
        // the scrolled position. The scroll down hides the phones' scroll-aware Add expense button
        // (#1035), so a short scroll up after it shows the button again; each scroll awaits its own
        // event, else both coalesce into one scroll down (#1170).
        const scrollBefore = await page.evaluate(async () => {
            const scrollAndWait = (top: number) => {
                const before = window.scrollY;
                window.scrollTo(0, top);
                // An instant scroll updates scrollY at once; unchanged, no scroll event would come.
                if (window.scrollY === before) {
                    throw new Error(`scrollTo(${top}) did not move the page from ${before}`);
                }
                // The scroll event is dispatched later, so the listener added now still gets it.
                return new Promise<void>(resolve => {
                    window.addEventListener('scroll', () => resolve(), { once: true });
                });
            };
            const spacer = document.createElement('div');
            spacer.style.height = '1500px';
            document.body.prepend(spacer);
            await scrollAndWait(1500);
            await scrollAndWait(window.scrollY - 20);
            return window.scrollY;
        });
        expect(scrollBefore).toBeGreaterThan(0);

        const dialog = await openNewExpense(page);
        const sheet = await openExpenseSplitSheet(dialog);

        // Stacked: the Split sheet over the expense editor closes first.
        await page.goBack();
        await expect(sheet).toBeHidden();
        await expect(dialog).toBeVisible();
        expect(page.url()).toBe(pageUrl);

        await page.goBack();
        await expect(dialog).toBeHidden();
        expect(page.url()).toBe(pageUrl);
        expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);

        // Closing with X leaves no Back step: the next Back leaves the group page as before.
        const reopened = await openNewExpense(page);
        await reopened.getByRole('button', { name: 'Close' }).click();
        await expect(reopened).toBeHidden();
        await page.goBack();
        await expect(page).toHaveURL('about:blank');
    });

    test('OVL-003 Back on a form with unsaved input asks to discard, as the close control does', async ({
        provisioning,
        signIn,
    }) => {
        const { payer, groupId } = await arrangeGroup(provisioning);
        const page = await signIn(payer);
        await openGroupWithGroupsList(page, groupId);
        const pageUrl = page.url();

        const dialog = await openNewExpense(page);
        await dialog.getByPlaceholder('0.00').fill('10');

        await page.goBack();
        const discard = page.getByRole('alertdialog', { name: 'Discard changes?' });
        await expect(discard).toBeVisible();

        // Back again is Cancel: the question goes, the input stays.
        await page.goBack();
        await expect(discard).toBeHidden();
        await expect(dialog.getByPlaceholder('0.00')).toHaveValue('10');

        await page.goBack();
        await discard.getByRole('button', { name: 'Discard' }).click();
        await expect(dialog).toBeHidden();
        expect(page.url()).toBe(pageUrl);
    });

    test('OVL-002 Back on an inner step of settle up goes one step back, then closes', async ({
        provisioning,
        signIn,
    }) => {
        const { payer, friend, groupId } = await arrangeGroup(provisioning);
        const page = await signIn(payer);
        const balances = await openGroupTab(page, groupId, 'Balances');
        const pageUrl = page.url();

        await groupSettleUpOpener(balances).click();
        const chooseDebt = page.getByRole('dialog', { name: 'Choose a debt' });
        await chooseDebt
            .getByRole('button', { name: new RegExp(escapeRegExp(friend.displayName)) })
            .click();
        const payment = page.getByRole('dialog', { name: 'Settle up' });
        await expect(payment).toBeVisible();

        await page.goBack();
        await expect(chooseDebt).toBeVisible();

        await page.goBack();
        await expect(chooseDebt).toBeHidden();
        await expect(payment).toBeHidden();
        expect(page.url()).toBe(pageUrl);
    });

    test('OVL-004 Delete group from the confirm lands on the dashboard; Back does not return to the group', async ({
        provisioning,
        signIn,
    }) => {
        // #1175: the confirm's close went Back while the router replaced the group page with the
        // dashboard; in Chromium the router saw that Back and stayed on the deleted group.
        const payer = await provisioning.register('E2E Payer');
        const groupId = await provisioning.createGroup(payer, `E2E Group ${uniqueSuffix()}`, []);
        const page = await signIn(payer);
        // A real entry before the group page on every engine (see the first test, #1170).
        await page.goto('about:blank');
        await openGroupWithGroupsList(page, groupId);

        // One member: the waiting state (#1180) with its Group settings row (a Sheet), on every layout.
        await visibleOne(page.getByRole('button', { name: 'Group settings' })).click();
        await visibleOne(page.getByRole('button', { name: 'Remove group', exact: true })).click();
        const confirm = page.getByRole('alertdialog', { name: 'Delete group' });
        await confirm.getByRole('button', { name: 'Delete', exact: true }).click();

        await expect(page).toHaveURL(/\/dashboard$/);
        await expect(page).toHaveTitle('ChipIn — Dashboard');
        await expect(confirm).toBeHidden();
        await expect(page.getByRole('button', { name: 'Group settings' })).toHaveCount(0);

        await page.goBack();
        // Not the deleted group: the entry before it.
        await expect(page).toHaveURL('about:blank');
    });
});
