import { useState } from 'react';
import { XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useExpenseModalStore } from 'store/expenseModalStore';

import { Banner, BannerAction } from 'basics/banner';
import { IconButton } from 'basics/buttons';

import { dismissExpenseFormTip, isExpenseFormTipShown } from '../../internal/expenseFormTip';
import { ExpenseHelpSheet } from '../expense-help-sheet/ExpenseHelpSheet';

import styles from './ExpenseFormTip.module.css';

/**
 * KB USR-117 (#140, p140-Form-Phone a): the tip under Paid by and Split of the new-expense form.
 * It names the defaults (you paid, everyone shares equally), opens the "How it works" sheet
 * (USR-118) and closes with its ×, which hides it for good on this device. Shown until the user
 * saved three new expenses on this device (`expenseFormTip`); never in an edit (the short form is
 * only the new-expense view). An info `Banner` that is part of the form from the start: no live
 * region, no art, nothing focused.
 */
const ExpenseFormTip = () => {
    const { t } = useTranslation('group');
    const userId = useExpenseModalStore(state => state.source.currentUser?.id);
    const [isDismissed, setIsDismissed] = useState(false);

    if (isDismissed || !isExpenseFormTipShown(userId)) {
        return null;
    }

    const onDismiss = () => {
        dismissExpenseFormTip(userId);
        setIsDismissed(true);
    };

    return (
        <Banner
            variant="info"
            role="none"
            long
            action={
                <IconButton
                    variant="ghost"
                    size="sm"
                    aria-label={t('expenses.modal.tip.hide')}
                    onClick={onDismiss}
                >
                    <XIcon />
                </IconButton>
            }
        >
            <div className={styles.content} data-expense-form-tip="">
                <p className={styles.title}>{t('expenses.modal.tip.title')}</p>
                <p className={styles.text}>{t('expenses.modal.tip.text')}</p>
                <ExpenseHelpSheet
                    trigger={
                        <BannerAction className={styles.action}>
                            {t('expenses.modal.tip.howItWorks')}
                        </BannerAction>
                    }
                />
            </div>
        </Banner>
    );
};

export { ExpenseFormTip };
