import { type FC, type ReactNode, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { cx } from 'helpers/cx';
import { hasDecimalFraction } from 'shared/money';

import type { BaseProps } from '../duck/types';

import { getAmountData, getAmountTypesBool } from './duck/selectors';
import type { AmountTypes, ClickFuncParams } from './duck/types';

import styles from './Amount.module.css';

interface Props extends BaseProps {
    type?: AmountTypes;
    isAbsolute?: boolean;
    tokenCode?: string | ReactNode; // ReactNode use only <span> with styles
    customPrefix?: string;
    customPrefixTooSmall?: string;
    className?: string;
    onClick?: (params: ClickFuncParams) => void;
}

const Amount: FC<Props> = ({
    value,
    money,
    tokenCode,
    precision,
    symbol,
    type = 'default',
    isAbsolute = true,
    customPrefix,
    customPrefixTooSmall,
    className,
    onClick,
}) => {
    const { t } = useTranslation('common');
    const { isInteger } = getAmountTypesBool(type);

    const {
        amountPart,
        amountString,
        bigAmount,
        decimalText,
        postfix,
        prefixLess,
        prefixSymbol,
        zerosPart,
    } = useMemo(
        () =>
            getAmountData({
                precision,
                symbol,
                tokenCode,
                type,
                isAbsolute,
                value,
                money,
                customPrefixTooSmall,
            }),
        [value, money, precision, symbol, tokenCode, type, isAbsolute, customPrefixTooSmall],
    );

    if (isInteger && hasDecimalFraction(decimalText)) {
        return t('amount.notInteger');
    }

    return (
        // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- styling-only migration (#895): the clickable span is unchanged; callers own the interaction
        <span
            className={cx(styles.root, className)}
            onClick={onClick && (() => onClick({ amountString, bigAmount }))}
        >
            {prefixLess}
            <span dir="ltr">{prefixLess ? prefixSymbol : customPrefix || prefixSymbol}</span>
            {amountPart}
            <span>{zerosPart}</span>
            {postfix && <> {postfix}</>}
        </span>
    );
};

export { Amount };
