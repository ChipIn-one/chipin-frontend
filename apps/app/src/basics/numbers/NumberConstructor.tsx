import type { FC } from 'react';

import { tryToNumber } from 'helpers/numbers';
import type { Money } from 'shared/money';

import type { BaseProps } from './duck/types';

interface CommonProps {
    isWithoutDash?: boolean;
    currencyName?: string;
}

/** Exactly one source: a legacy `value` (a dash when absent or invalid) or exact `money`. */
type SourceProps = { value?: NumericValue; money?: never } | { money: Money; value?: never };

type Props = CommonProps & SourceProps;

export function constructNumberComponent<P extends BaseProps>(
    Comp: FC<P>,
): FC<Props & Omit<P, 'symbol' | 'value' | 'money'>> {
    return ({ value, money, isWithoutDash = false, className, ...rest }) => {
        if (money) {
            const moneyProps = { money, className, ...rest } as P;

            return <Comp {...moneyProps} />;
        }

        const numberValue = tryToNumber(value);
        if (isWithoutDash && numberValue === null) {
            return null;
        }

        if (numberValue === null) {
            // eslint-disable-next-line
            return <span className={className}>—</span>;
        }

        const componentProps = { value: numberValue, className, ...rest } as P;

        return <Comp {...componentProps} />;
    };
}
