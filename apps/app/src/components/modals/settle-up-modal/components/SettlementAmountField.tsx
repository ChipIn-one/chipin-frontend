import { type FocusEvent, type MouseEvent, type ReactNode, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { legacyAmountFromMoney } from 'entities/balance';
import { minorUnits, type Money } from 'shared/money';

import { Amount } from 'basics';
import { AmountField } from 'basics/field';
import { SegmentedControl } from 'basics/SegmentedControl';
import type { SelectItem } from 'basics/Select';
import { SearchSelect } from 'components/search-select';

import styles from './SettlementAmountField.module.css';

/** The amount presets of Settle up (#1009, Flow-SettleUp boards b, b2, b3); Full is the default. */
const SETTLEMENT_PRESETS = {
    FULL: 'full',
    HALF: 'half',
    OTHER: 'other',
} as const;

type SettlementPreset = (typeof SETTLEMENT_PRESETS)[keyof typeof SETTLEMENT_PRESETS];

const isSettlementPreset = (value: string): value is SettlementPreset =>
    Object.values<string>(SETTLEMENT_PRESETS).includes(value);

interface Props {
    amount: string;
    currency: string;
    currencyItems: SelectItem[];
    /** The exact debt: the field's maximum ("Remaining after this", the over-debt error). */
    owed: Money;
    preset: SettlementPreset;
    /** A caption under the field while nothing remains: what the payment settles in full. */
    hint: ReactNode;
    onAmountChange: (amount: string) => void;
    onPresetChange: (preset: SettlementPreset) => void;
    onCurrencyChange: (currency: string) => void;
}

const renderAmount = (money: Money) => (
    <Amount
        value={legacyAmountFromMoney(money)}
        tokenCode={money.currency}
        precision={minorUnits(money.currency)}
    />
);

/**
 * The Settle up amount (#1009): the hero AmountField with the debt as its maximum, then the
 * Full / Half / Other amount SegmentedControl. Full and Half fill the field; picking Other amount
 * (a pointer, Enter or Space; arrow keys only move the focus through the radio group, never the
 * value) focuses the field with its text selected, and typing in it also picks Other amount
 * (Flow-SettleUp-Phone b2). With debts in more than one currency the currency chip opens the
 * picker of those currencies; with one it is static.
 */
const SettlementAmountField = ({
    amount,
    currency,
    currencyItems,
    owed,
    preset,
    hint,
    onAmountChange,
    onPresetChange,
    onCurrencyChange,
}: Props) => {
    const { t } = useTranslation(['friends', 'common', 'currencies']);
    const inputRef = useRef<HTMLInputElement>(null);
    // The first click after focus would otherwise move the caret and drop the focus selection.
    const isSelectOnClickPending = useRef(false);

    const onAmountFocus = (event: FocusEvent<HTMLInputElement>) => {
        isSelectOnClickPending.current = true;
        event.currentTarget.select();
    };

    // Once the user edits or leaves the field, a later click must place the caret, not select all.
    const onAmountKeyDown = () => {
        isSelectOnClickPending.current = false;
    };

    const onAmountBlur = () => {
        isSelectOnClickPending.current = false;
    };

    const onAmountClick = (event: MouseEvent<HTMLInputElement>) => {
        if (!isSelectOnClickPending.current) {
            return;
        }

        isSelectOnClickPending.current = false;
        event.currentTarget.select();
    };

    const onSegmentChange = (value: string) => {
        if (!isSettlementPreset(value)) {
            return;
        }
        onPresetChange(value);

        // Only a pick changes the value (an arrow key moves the focus, not the selection), so
        // Other amount always focuses the field. Focusing selects the amount (onAmountFocus), so
        // typing replaces it.
        if (value === SETTLEMENT_PRESETS.OTHER) {
            inputRef.current?.focus();
        }
    };

    const currencyPickerItems = currencyItems.map(({ value }) => ({
        value,
        label: t(`currencies:${value}`),
        searchFields: [value, t(`currencies:${value}`)],
    }));

    return (
        <div className={styles.root}>
            <AmountField
                ref={inputRef}
                label={t('friends:settleUp.paymentAmount')}
                isLabelHidden
                value={amount}
                onValueChange={onAmountChange}
                currency={currency}
                renderCurrencyPicker={
                    currencyItems.length > 1
                        ? chip => (
                              <SearchSelect
                                  items={currencyPickerItems}
                                  value={currency}
                                  searchPlaceholder={t('currencies:searchPlaceholder')}
                                  emptyText={t('currencies:searchEmpty')}
                                  triggerElement={chip}
                                  triggerWidth="content"
                                  contentWidth="content"
                                  contentMinWidth="240px"
                                  contentMaxWidth="var(--radix-popover-content-available-width)"
                                  onChange={onCurrencyChange}
                              />
                          )
                        : undefined
                }
                max={owed}
                renderAmount={renderAmount}
                hint={hint}
                onFocus={onAmountFocus}
                onClick={onAmountClick}
                onKeyDown={onAmountKeyDown}
                onBlur={onAmountBlur}
                autoFocus
            />

            <SegmentedControl
                aria-label={t('friends:settleUp.amountPresets')}
                fill
                value={preset}
                onValueChange={onSegmentChange}
                items={[
                    { value: SETTLEMENT_PRESETS.FULL, label: t('friends:settleUp.full') },
                    { value: SETTLEMENT_PRESETS.HALF, label: t('friends:settleUp.half') },
                    {
                        value: SETTLEMENT_PRESETS.OTHER,
                        label: t('friends:settleUp.otherAmount'),
                    },
                ]}
            />
        </div>
    );
};

export { SETTLEMENT_PRESETS, SettlementAmountField, type SettlementPreset };
