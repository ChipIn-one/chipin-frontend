import { useRef, useState } from 'react';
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

import {
    SETTLEMENT_PRESETS,
    SettlementAmountField,
    type SettlementPreset,
} from './SettlementAmountField';
import { SettlementDebtSummary } from './SettlementDebtSummary';
import { SettlementStatus } from './SettlementStatus';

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
    const [currency, setCurrency] = useState(initialCurrency);
    const isSubmitInFlight = useRef(false);
    const [isSubmitPending, setIsSubmitPending] = useState(false);
    const selectedBalance = selectSettlementBalance(balances, currency);
    const [amount, setAmount] = useState(() => getSettlementAmount(selectedBalance));
    const [preset, setPreset] = useState<SettlementPreset>(SETTLEMENT_PRESETS.FULL);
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
        setPreset(SETTLEMENT_PRESETS.FULL);
        setAmount(getSettlementAmount(nextBalance));
    };

    // Full fills the debt rounded to minor units (3.3350 USD → "3.34"), which the field takes and
    // which still sends the exact debt (`resolveSettleAmount`, spec 03 §4.5). Half is half of the
    // exact debt rounded half-up to minor units, at least one minor unit (`halfSettlePrefill`:
    // 45.00 → 22.50, 0.05 → 0.03, 0.0003 → 0.01, which settles that debt in full).
    const onPresetChange = (nextPreset: SettlementPreset) => {
        setPreset(nextPreset);

        if (nextPreset === SETTLEMENT_PRESETS.FULL) {
            setAmount(getSettlementAmount(selectedBalance));
        } else if (nextPreset === SETTLEMENT_PRESETS.HALF) {
            setAmount(getHalfSettlementAmount(selectedBalance));
        }
    };

    // Typing an amount picks Other amount (Flow-SettleUp-Phone b2).
    const onAmountChange = (nextAmount: string) => {
        setPreset(SETTLEMENT_PRESETS.OTHER);
        setAmount(nextAmount);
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

                    {/* The over-debt error and "Remaining after this" are the field's (`max`). */}
                    <SettlementAmountField
                        amount={amount}
                        currency={currency}
                        currencyItems={currencyItems}
                        owed={settlement.owed}
                        preset={preset}
                        hint={
                            settlement.fullSettlementAmount &&
                            t('friends:settleUp.fullSettlementHint', {
                                amount: moneyLedgerText(settlement.fullSettlementAmount),
                                currency: settlement.fullSettlementAmount.currency,
                            })
                        }
                        onAmountChange={onAmountChange}
                        onPresetChange={onPresetChange}
                        onCurrencyChange={onCurrencyChange}
                    />

                    {settlement.isDebtSettled && <SettlementStatus />}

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
