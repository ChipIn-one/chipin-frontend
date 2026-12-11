import { afterEach, expect, test } from 'vitest';

import { lsKeyExpenseFormTip } from 'constants/localstorage';
import { clearExpenseFormTip, getExpenseFormTip } from 'helpers/localStorage';

import {
    dismissExpenseFormTip,
    EXPENSE_FORM_TIP_SAVES,
    isExpenseFormTipShown,
    recordExpenseFormTipSave,
} from './expenseFormTip';

const USER = 'user-1';
const OTHER = 'user-2';

afterEach(() => {
    clearExpenseFormTip(USER);
    clearExpenseFormTip(OTHER);
});

test('USR-117 the tip shows until three new expenses were saved, then stops counting', () => {
    expect(EXPENSE_FORM_TIP_SAVES).toBe(3);

    for (let saved = 0; saved < EXPENSE_FORM_TIP_SAVES; saved += 1) {
        expect(isExpenseFormTipShown(USER)).toBe(true);
        recordExpenseFormTipSave(USER);
    }

    expect(isExpenseFormTipShown(USER)).toBe(false);
    recordExpenseFormTipSave(USER);
    expect(getExpenseFormTip(USER).savedCount).toBe(EXPENSE_FORM_TIP_SAVES);
});

test('USR-117 closing the tip hides it for good on this device, for this user only', () => {
    dismissExpenseFormTip(USER);

    expect(isExpenseFormTipShown(USER)).toBe(false);
    expect(isExpenseFormTipShown(OTHER)).toBe(true);
});

test('USR-117 no signed-in user: no tip and nothing stored', () => {
    recordExpenseFormTipSave(undefined);
    dismissExpenseFormTip(undefined);

    expect(isExpenseFormTipShown(undefined)).toBe(false);
});

test('USR-117 an invalid stored record reads as a fresh one', () => {
    localStorage.setItem(lsKeyExpenseFormTip(USER), '{"savedCount":-2,"isDismissed":"yes"}');
    expect(getExpenseFormTip(USER)).toEqual({ savedCount: 0, isDismissed: false });

    localStorage.setItem(lsKeyExpenseFormTip(USER), 'not json');
    expect(isExpenseFormTipShown(USER)).toBe(true);
});
