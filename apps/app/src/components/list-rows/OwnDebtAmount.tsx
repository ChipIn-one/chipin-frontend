import { useTranslation } from 'react-i18next';

import { getBalanceDirection } from 'helpers/currencies';
import type { Money } from 'shared/money';

import { RowAmount } from 'basics/list';
import { Amount } from 'basics/numbers';

interface Props {
    /** The viewer's net with this person or group: positive is owed to the viewer. */
    amount: Money;
    currency: string;
}

/**
 * The viewer's own debt as a row trailing: the absolute amount in its debt colour with the
 * direction in words under it ("You are owed", "You owe", "Settled up"); never a minus sign. The
 * amount is whole (2 decimals, no K/M abbreviation): a row states the exact debt.
 */
const OwnDebtAmount = ({ amount, currency }: Props) => {
    const { t } = useTranslation('common');
    const direction = getBalanceDirection(amount);
    const tone = direction === 'owed' ? 'owed' : direction === 'owe' ? 'owing' : 'settled';
    const word =
        direction === 'owed'
            ? t('balances.youAreOwed')
            : direction === 'owe'
              ? t('balances.youOwe')
              : t('balances.settledUp');

    return (
        <RowAmount
            tone={tone}
            word={word}
            amount={<Amount money={amount} tokenCode={currency} precision={2} />}
        />
    );
};

export { OwnDebtAmount };
