import { PROP_COLOR } from '@chipin/tokens/theme';
import { Theme } from '@radix-ui/themes';
import { render } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { currencyCode, fromUnits, type Money } from 'shared/money';

import { SettlementDebtSummary } from './SettlementDebtSummary';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, options?: { name?: string }) =>
            options?.name ? `${key}:${options.name}` : key,
        i18n: { resolvedLanguage: 'en' },
    }),
}));

// An amount written as a ledger decimal of scale 4 ("10.4" → 104_000n).
const money = (decimal: string, currency: string): Money => {
    const [integer = '0', fraction = ''] = decimal.split('.');

    return fromUnits(BigInt(`${integer}${fraction.padEnd(4, '0')}`), currencyCode(currency));
};

const friend = {
    id: 'user-2',
    email: 'bob@example.com',
    displayName: 'Bob Builder',
    picture: null,
    createdAt: 1,
    updatedAt: 1,
};

const summaryText = (amount: Money) => {
    const { container } = render(
        <SettlementDebtSummary
            friend={friend}
            summaryUser={friend}
            isFriendPayer={false}
            amount={amount}
            color={PROP_COLOR.debtOwing}
        />,
        { wrapper: Theme },
    );

    return container.querySelector('[data-debt-summary]')?.textContent ?? '';
};

// #481: the summary shows a 4-decimal balance in the currency's minor units, as the field does.
test.each([
    ['33.3333', 'USD', '33.33 USD'],
    ['10.4', 'JPY', '10 JPY'],
    ['1.2345', 'KWD', '1.235 KWD'],
])('#481 the debt summary shows %s %s as %s', (decimal, currency, expected) => {
    expect(summaryText(money(decimal, currency))).toContain(expected);
});

test('#481 a JPY debt summary has no fraction', () => {
    expect(summaryText(money('10.4', 'JPY'))).not.toMatch(/10[.,]\d/);
});

test('#481 a USD debt below one cent shows as "< 0.01"', () => {
    expect(summaryText(money('0.004', 'USD'))).toContain('< 0.01 USD');
});
