import { ChevronDownIcon } from 'lucide-react';
import type { ChangeEvent, ComponentPropsWithRef, FocusEvent, ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { cx } from 'helpers/cx';
import { parseAmountInput } from 'helpers/numbers';
import { compare, type Money, parseMoneyInput, sub } from 'shared/money';

import { Field, FIELD_INPUT_CLASS, FieldBox } from './Field';
import { useFieldError } from './useFieldError';

import styles from './AmountField.module.css';

/** The hero field fits 1 234 567 890.00 at 24 px in a 343 phone field (Comp-Inputs board). */
const MAX_INTEGER_DIGITS = 10;
/** Font steps by length: 40/48 up to 8 characters, 32/40 for 9-12, 24/32 from 13. */
const FONT_STEP_MD_FROM = 9;
const FONT_STEP_SM_FROM = 13;

type AmountFontStep = 'lg' | 'md' | 'sm';

const fontStepOf = (text: string): AmountFontStep => {
    if (text.length >= FONT_STEP_SM_FROM) {
        return 'sm';
    }
    return text.length >= FONT_STEP_MD_FROM ? 'md' : 'lg';
};

/** The locale decimal separator, for display only (not money: the digits are not formatted). */
const decimalSeparatorOf = (locale: string | undefined): '.' | ',' =>
    (1.5).toLocaleString(locale).includes(',') ? ',' : '.';

type MaxProps =
    | { max?: undefined; renderAmount?: undefined }
    | {
          /** The most the field takes (Settle up: the debt); over it the error shows as you type. */
          max: Money;
          /** Renders an amount through `Amount` for the over-limit error and the remaining hint. */
          renderAmount: (money: Money) => ReactNode;
      };

type AmountFieldProps = Omit<
    ComponentPropsWithRef<'input'>,
    | 'id'
    | 'value'
    | 'defaultValue'
    | 'onChange'
    | 'type'
    | 'inputMode'
    | 'size'
    | 'max'
    | 'children'
    | 'aria-invalid'
    | 'aria-describedby'
> &
    MaxProps & {
        id?: string;
        label: ReactNode;
        isLabelHidden?: boolean;
        /** The amount text with "." as the separator ("12.5"); shown with the locale separator. */
        value: string;
        onValueChange: (value: string) => void;
        /** The currency code, always shown (the chip, or the code after an inline amount). */
        currency: string;
        /** Makes the chip a button that opens the currency picker. */
        onCurrencyClick?: () => void;
        /** Fraction digits allowed while typing (the currency minor units); `null`: no limit. */
        maxFractionDigits?: number | null;
        /** hero: the 72 box in T6; inline: the 44 split-row field. */
        variant?: 'hero' | 'inline';
        hint?: ReactNode;
        /** The validation message; shown after blur or a submit attempt (#1025). */
        error?: ReactNode;
        isSubmitAttempted?: boolean;
        isErrorVisible?: boolean;
        errorLive?: 'alert' | 'polite';
        className?: string;
        boxClassName?: string;
    };

/** The money field: decimal keyboard, "." or ",", the currency chip right, an optional maximum. */
const AmountField = ({
    id,
    label,
    isLabelHidden,
    value,
    onValueChange,
    currency,
    onCurrencyClick,
    maxFractionDigits = 2,
    variant = 'hero',
    hint,
    error,
    isSubmitAttempted,
    isErrorVisible,
    errorLive,
    max,
    renderAmount,
    className,
    boxClassName,
    disabled,
    readOnly,
    placeholder,
    onBlur,
    ...inputProps
}: AmountFieldProps) => {
    const { t, i18n } = useTranslation('common');
    const separator = decimalSeparatorOf(i18n.resolvedLanguage);
    const displayValue = separator === '.' ? value : value.replace('.', separator);
    const amount = max && value !== '' ? parseMoneyInput(value, max.currency) : null;
    const isOverMax = Boolean(max && amount && compare(amount, max) > 0);
    const { visibleError, markTouched } = useFieldError({
        error,
        isSubmitAttempted,
        isErrorVisible,
    });
    // The limit is known, so going over it shows at once (Settle up board b3).
    const overMaxError = isOverMax && max && renderAmount && (
        <Trans
            t={t}
            i18nKey="field.amount.overMax"
            components={{ amount: <span className={styles.hintAmount}>{renderAmount(max)}</span> }}
        />
    );
    const remainingHint = max && renderAmount && amount && !isOverMax && (
        <Trans
            t={t}
            i18nKey="field.amount.remaining"
            components={{
                amount: <span className={styles.hintAmount}>{renderAmount(sub(max, amount))}</span>,
            }}
        />
    );

    const onChange = (event: ChangeEvent<HTMLInputElement>) => {
        const parsed = parseAmountInput(event.target.value, maxFractionDigits, value);
        const [integer = ''] = parsed?.split('.') ?? [];

        if (parsed !== null && integer.length <= MAX_INTEGER_DIGITS) {
            onValueChange(parsed);
        }
    };

    const onInputBlur = (event: FocusEvent<HTMLInputElement>) => {
        markTouched();
        onBlur?.(event);
    };

    const isHero = variant === 'hero';
    const chipLabel = t('field.amount.currency', { code: currency });
    const chip = onCurrencyClick ? (
        <button
            type="button"
            className={styles.chip}
            aria-label={chipLabel}
            disabled={disabled || readOnly}
            onClick={onCurrencyClick}
        >
            {currency}
            <ChevronDownIcon className={styles.chipIcon} aria-hidden />
        </button>
    ) : (
        <span className={styles.chip} data-disabled={disabled || undefined}>
            {currency}
        </span>
    );

    return (
        <Field
            id={id}
            label={label}
            isLabelHidden={isLabelHidden}
            hint={remainingHint || hint}
            error={overMaxError || visibleError}
            errorLive={errorLive}
            className={className}
        >
            {control => (
                <FieldBox
                    className={cx(isHero && styles.hero, boxClassName)}
                    size={isHero ? 'md' : 'inline'}
                    isInvalid={control['aria-invalid']}
                    isDisabled={disabled}
                    isReadOnly={readOnly}
                >
                    <input
                        {...inputProps}
                        {...control}
                        className={cx(
                            FIELD_INPUT_CLASS,
                            isHero ? styles.heroInput : styles.inlineInput,
                        )}
                        data-font-step={isHero ? fontStepOf(displayValue) : undefined}
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder={placeholder ?? `0${separator}00`}
                        value={displayValue}
                        disabled={disabled}
                        readOnly={readOnly}
                        onChange={onChange}
                        onBlur={onInputBlur}
                    />
                    {isHero ? chip : <span className={styles.inlineCode}>{currency}</span>}
                </FieldBox>
            )}
        </Field>
    );
};

export { AmountField, type AmountFieldProps };
