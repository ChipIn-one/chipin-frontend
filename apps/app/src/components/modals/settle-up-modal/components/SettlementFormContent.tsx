import { useId, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { legacyAmountFromMoney } from 'entities/balance';
import { toast } from 'helpers/toast';
import { toastLedgerWriteError, useIsLedgerEntryCreating } from 'hooks/useLedgerMutations';
import { useSelfUser } from 'hooks/useSelfUser';
import { minorUnits, moneyLedgerText } from 'shared/money';

import { Amount } from 'basics';
import { Banner } from 'basics/banner';
import { Button } from 'basics/buttons';
import { OverlayScroll, StickyActionBar } from 'basics/overlays';
import type { SelectItem } from 'basics/Select';

import {
    getHalfSettlementAmount,
    getSettlementAmount,
    getSettlementViewModel,
    selectSettlementBalance,
} from '../internal';
import type { FriendSettleUpProps } from '../types';

import { SettlementAmountField } from './SettlementAmountField';
import { SettlementDebtSummary } from './SettlementDebtSummary';
import SettlementStatus from './SettlementStatus';

import styles from './SettlementFormContent.module.css';

interface Props extends Pick<
    FriendSettleUpProps,
    'friend' | 'balances' | 'initialCurrency' | 'onSubmit'
> {
    onClose: () => void;
}

const SettlementFormContent = ({ friend, balances, initialCurrency, onSubmit, onClose }: Props) => {
    const { t } = useTranslation(['common', 'friends', 'toasts']);
    const user = useSelfUser();
    const isSubmitting = useIsLedgerEntryCreating();
    const amountInputId = useId();
    const [currency, setCurrency] = useState(initialCurrency);
    const isSubmitInFlight = useRef(false);
    const [isSubmitPending, setIsSubmitPending] = useState(false);
    const selectedBalance = selectSettlementBalance(balances, currency);
    const [amount, setAmount] = useState(() => getSettlementAmount(selectedBalance));
    const currencyItems: SelectItem[] = balances.map(({ net }) => ({
        value: net.currency,
        label: net.currency,
    }));

    if (!user) {
        return null;
    }

    const settlement = getSettlementViewModel({
        user,
        friend,
        balance: selectedBalance,
        amount,
    });

    const onCurrencyChange = (nextCurrency: string) => {
        const nextBalance = selectSettlementBalance(balances, nextCurrency);

        setCurrency(nextCurrency);
        setAmount(getSettlementAmount(nextBalance));
    };

    // The selected currency left the balances (a refetch): the fallback balance is another
    // currency, so the typed amount is never sent in it.
    const isCurrencyStale = selectedBalance.net.currency !== currency;
    const draft = isCurrencyStale ? null : settlement.settlement;

    const onFormSubmit = () => {
        if (isSubmitInFlight.current || isSubmitting || !draft) {
            return;
        }

        // A ref also prevents a second click before React flushes the loading state.
        isSubmitInFlight.current = true;
        setIsSubmitPending(true);

        onSubmit(draft)
            .then(() => {
                onClose();
                toast.success(t('toasts:settlement.created'));
            })
            .catch((error: unknown) => {
                toastLedgerWriteError(error, t('toasts:common.requestFailed'));
            })
            .finally(() => {
                isSubmitInFlight.current = false;
                setIsSubmitPending(false);
            });
    };

    // Owner Q5 (#1010): the primary states the amount it records ("Record 45.00 USD"); with no
    // amount that can be sent it keeps the plain verb.
    const recordLabel = draft ? (
        <Trans
            t={t}
            i18nKey="friends:settleUp.recordAmount"
            components={{
                amount: (
                    <Amount
                        value={legacyAmountFromMoney(draft.amount)}
                        tokenCode={draft.amount.currency}
                        precision={minorUnits(draft.amount.currency)}
                    />
                ),
            }}
        />
    ) : (
        t('friends:settleUp.recordPayment')
    );

    return (
        <>
            <OverlayScroll>
                <div className={styles.root}>
                    <SettlementDebtSummary
                        friend={friend}
                        summaryUser={settlement.summaryUser}
                        isFriendPayer={settlement.isFriendPayer}
                        amount={settlement.owed}
                        color={settlement.debtColor}
                    />

                    <SettlementAmountField
                        inputId={amountInputId}
                        amount={amount}
                        currency={currency}
                        currencyItems={currencyItems}
                        maxFractionDigits={minorUnits(settlement.owed.currency)}
                        error={
                            settlement.isAboveDebt ? t('friends:settleUp.amountAboveDebt') : null
                        }
                        isAmountInvalid={settlement.isAmountInvalid}
                        hint={
                            settlement.fullSettlementAmount &&
                            t('friends:settleUp.fullSettlementHint', {
                                amount: moneyLedgerText(settlement.fullSettlementAmount),
                                currency: settlement.fullSettlementAmount.currency,
                            })
                        }
                        onAmountChange={setAmount}
                        onCurrencyChange={onCurrencyChange}
                        onUseFullDebt={() => setAmount(getSettlementAmount(selectedBalance))}
                        onUseHalfDebt={() => setAmount(getHalfSettlementAmount(selectedBalance))}
                    />

                    <SettlementStatus
                        isDebtSettled={settlement.isDebtSettled}
                        remainingAmount={settlement.remaining}
                        color={settlement.debtColor}
                    />

                    <Banner variant="info" role="none">
                        {t('friends:settleUp.noMoneyMoves')}
                    </Banner>
                </div>
            </OverlayScroll>

            <StickyActionBar
                primary={
                    <Button
                        variant="primary"
                        disabled={!draft || isSubmitting || isSubmitPending}
                        loading={isSubmitting || isSubmitPending}
                        onClick={onFormSubmit}
                    >
                        {recordLabel}
                    </Button>
                }
            />
        </>
    );
};

export { SettlementFormContent };
