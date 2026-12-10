// #1123: nothing focuses a text field by itself, so the on-screen keyboard opens only on the
// user's tap. A phone viewport with touch on every profile of playwright.config.ts: opening the
// expense editor and a picker sheet leaves the focus in the overlay but never in an input.
import type { Page } from '@playwright/test';

import { expect, test } from '../support/fixtures';
import {
    languageControl,
    openGroupWithGroupsList,
    uniqueSuffix,
    visibleAddExpenseOpener,
} from '../support/ui';

// `isMobile` is not supported by Firefox: the viewport and touch are enough for the phone layout.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

/** What has the focus: inside the open dialog, and whether it is a text field. */
const readFocus = (page: Page) =>
    page.evaluate(() => {
        const active = document.activeElement;
        const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));

        return {
            isInDialog: dialogs.some(dialog => dialog.contains(active)),
            isTextField:
                active instanceof HTMLInputElement ||
                active instanceof HTMLTextAreaElement ||
                (active instanceof HTMLElement && active.isContentEditable),
        };
    });

/** Waits until the overlay has taken the focus, then asserts it is not a text field. */
const expectNoTextFieldFocused = async (page: Page) => {
    await expect.poll(async () => (await readFocus(page)).isInDialog).toBe(true);
    expect((await readFocus(page)).isTextField).toBe(false);
    // A late focus (after the open animation, an animation frame or a zero-delay timer) must not
    // reach a text field either; wait on those conditions, not on a fixed sleep.
    await expect
        .poll(() =>
            page.evaluate(
                () =>
                    document
                        .getAnimations()
                        // An endless animation (a spinner) never finishes; only finite ones are waited on.
                        .filter(
                            a =>
                                a.playState === 'running' &&
                                a.effect?.getTiming().iterations !== Infinity,
                        ).length,
            ),
        )
        .toBe(0);
    await page.evaluate(
        () =>
            new Promise<void>(resolve => {
                requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 0)));
            }),
    );
    expect((await readFocus(page)).isTextField).toBe(false);
};

test.describe('#1123 no auto-focus of text fields on a phone', () => {
    test('opening Add expense focuses no text field', async ({ provisioning, signIn }) => {
        const payer = await provisioning.register('E2E Payer');
        const friend = await provisioning.register('E2E Friend');
        await provisioning.makeFriends(payer, friend);
        const groupId = await provisioning.createGroup(payer, `E2E Group ${uniqueSuffix()}`, [
            friend,
        ]);
        const page = await signIn(payer);
        await openGroupWithGroupsList(page, groupId);

        // No expense yet: on a phone the pinned "Add the first expense" opens the editor (#1180).
        await (await visibleAddExpenseOpener(page)).click();
        await expect(page.getByRole('dialog', { name: 'New expense' })).toBeVisible();

        await expectNoTextFieldFocused(page);
    });

    test('opening a picker sheet focuses no text field', async ({ provisioning, signIn }) => {
        const user = await provisioning.register('E2E Picker');
        const page = await signIn(user);
        await page.goto('/settings');

        // The language picker row opens the Combobox sheet (#1014) with its search box; from `lg`
        // the desktop select opens its listbox in place (#1235). Both list the languages.
        await languageControl(page, 'Interface language', 'English').click();
        await expect(page.getByRole('option', { name: 'Russian', exact: true })).toBeVisible();

        await expectNoTextFieldFocused(page);
    });
});
