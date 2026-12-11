import { getExpenseFormTip, setExpenseFormTip } from 'helpers/localStorage';

/** KB USR-117: the tip shows until this many new expenses were saved on the device. */
const EXPENSE_FORM_TIP_SAVES = 3;

/**
 * KB USR-117: the new-expense form tip is shown to the signed-in user until they saved three new
 * expenses on this device or closed it. No user (not signed in yet): no tip.
 */
const isExpenseFormTipShown = (userId: string | undefined): boolean => {
    if (!userId) {
        return false;
    }
    const { savedCount, isDismissed } = getExpenseFormTip(userId);

    return !isDismissed && savedCount < EXPENSE_FORM_TIP_SAVES;
};

/** KB USR-117: a new expense was saved (online or queued); the count stops at the limit. */
const recordExpenseFormTipSave = (userId: string | undefined): void => {
    if (!userId) {
        return;
    }
    const record = getExpenseFormTip(userId);

    if (record.isDismissed || record.savedCount >= EXPENSE_FORM_TIP_SAVES) {
        return;
    }
    setExpenseFormTip(userId, { ...record, savedCount: record.savedCount + 1 });
};

/** KB USR-117: the tip's × hides it for good on this device. */
const dismissExpenseFormTip = (userId: string | undefined): void => {
    if (!userId) {
        return;
    }
    setExpenseFormTip(userId, { ...getExpenseFormTip(userId), isDismissed: true });
};

export {
    dismissExpenseFormTip,
    EXPENSE_FORM_TIP_SAVES,
    isExpenseFormTipShown,
    recordExpenseFormTipSave,
};
