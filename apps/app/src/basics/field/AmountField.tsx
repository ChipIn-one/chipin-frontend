import {
    type ChangeEvent,
    type ComponentPropsWithRef,
    type FocusEvent,
    type ReactElement,
    type ReactNode,
    useLayoutEffect,
    useRef,
} from 'react';
import { ChevronDownIcon } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';

import { cx } from 'helpers/cx';
import { parseAmountInput } from 'helpers/numbers';
import {
    compare,
    decimalSeparator,
    fromUnits,
    ledgerUnitsPerMinor,
    minorUnits,
    type Money,
    negate,
    parseMoneyInput,
    sign,
    sub,
} from 'shared/money';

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

const LONE_SEPARATOR = /^[.,]$/;
const SPACES = /\s/g;

/**
 * The next field text with `max` (new money code): `parseMoneyInput` of the limit currency decides
 * (minor units, "," or ".", spaces of a pasted "1 234,56"); while typing, '' and a lone separator
 * also pass, the separator only in a currency with fraction digits (none in JPY). Returns the text
 * with "." and no spaces, or `null` to refuse the keystroke.
 */
const nextMoneyText = (raw: string, max: Money, maxFractionDigits: number | null) => {
    const compact = raw.replace(SPACES, '');

    if (compact === '' || (LONE_SEPARATOR.test(compact) && minorUnits(max.currency) > 0)) {
        return compact.replace(',', '.');
    }
    if (!parseMoneyInput(compact, max.currency)) {
        return null;
    }
    const text = compact.replace(',', '.');
    const [, fraction = ''] = text.split('.');

    return maxFractionDigits === null || fraction.length <= maxFractionDigits ? text : null;
};

type MaxProps =
    | { max?: undefined; renderAmount?: undefined }
    | {
          /**
           * The most the field takes (Settle up: the debt); over it the error shows as you type.
           * Within one minor unit of it counts as it (a debt finer than the currency's cents).
           */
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
        /**
         * Makes the chip a button and renders it inside a picker whose trigger it becomes: pass it
         * as the `trigger` of a `Combobox` (`CurrencyCombobox`). The picker opens from the chip and
         * gives the focus back to it on close.
         */
        renderCurrencyPicker?: (chip: ReactElement) => ReactNode;
        /** The id of a note about the currency (where it came from): the chip's description. */
        currencyDescribedBy?: string;
        /**
         * A blur towards this target does not count as leaving the field for the error timing
         * (#1025): a control that only shows more of the form (KB EXP-075 More options).
         */
        isBlurIgnored?: (relatedTarget: EventTarget | null) => boolean;
        /**
         * Fraction digits allowed while typing; `null`: no limit. Default 2, or with `max` the
         * minor units of its currency.
         */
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
    renderCurrencyPicker,
    currencyDescribedBy,
    isBlurIgnored,
    maxFractionDigits: maxFractionDigitsProp,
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
    ref,
    ...inputProps
}: AmountFieldProps) => {
    const { t, i18n } = useTranslation('common');
    const inputRef = useRef<HTMLInputElement | null>(null);
    // The caret of an accepted keystroke, put back after React writes the normalised text.
    const pendingCaretRef = useRef<number | null>(null);
    // With `max`, the limit currency decides the fraction digits (JPY 0, KWD 3).
    const defaultFractionDigits = max ? minorUnits(max.currency) : 2;
    const maxFractionDigits =
        maxFractionDigitsProp === undefined ? defaultFractionDigits : maxFractionDigitsProp;
    const separator = decimalSeparator(i18n.resolvedLanguage);
    const displayValue = separator === '.' ? value : value.replace('.', separator);
    const amount = max && value !== '' ? parseMoneyInput(value, max.currency) : null;
    // The field holds currency minor units while `max` may be finer (a debt of 3.3350 USD): an
    // amount less than one minor unit away from `max` counts as `max` (3.34 is not over it and
    // leaves nothing), so the limit and the remaining hint agree with what the caller sends.
    const oneMinor = max ? fromUnits(ledgerUnitsPerMinor(max.currency), max.currency) : null;
    // Only a positive amount leaves something: 0 is no payment, so it shows no "Remaining".
    const remaining = max && amount && sign(amount) > 0 ? sub(max, amount) : null;
    const isOverMax = Boolean(oneMinor && remaining && compare(remaining, negate(oneMinor)) <= 0);
    const hasRemaining = Boolean(oneMinor && remaining && compare(remaining, oneMinor) >= 0);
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
    const remainingHint = renderAmount && remaining && hasRemaining && (
        <Trans
            t={t}
            i18nKey="field.amount.remaining"
            components={{
                amount: <span className={styles.hintAmount}>{renderAmount(remaining)}</span>,
            }}
        />
    );

    useLayoutEffect(() => {
        const caret = pendingCaretRef.current;
        const input = inputRef.current;

        pendingCaretRef.current = null;

        if (caret !== null && input && input.ownerDocument.activeElement === input) {
            const position = Math.min(caret, input.value.length);

            input.setSelectionRange(position, position);
        }
    }, [displayValue]);

    const setInputRef = (element: HTMLInputElement | null) => {
        inputRef.current = element;

        if (typeof ref === 'function') {
            ref(element);
        } else if (ref) {
            ref.current = element;
        }
    };

    const onChange = (event: ChangeEvent<HTMLInputElement>) => {
        const raw = event.target.value;
        // Without `max` the legacy store path (Add expense) keeps `parseAmountInput`.
        const parsed = max
            ? nextMoneyText(raw, max, maxFractionDigits)
            : parseAmountInput(raw, maxFractionDigits, value);
        const [integer = ''] = parsed?.split('.') ?? [];

        if (parsed === value) {
            // Nothing changes, so no render puts a caret back: a kept one would land later, when
            // a preset (Settle up Full or Half) fills the focused field.
            pendingCaretRef.current = null;
            return;
        }
        if (parsed !== null && integer.length <= MAX_INTEGER_DIGITS) {
            // Spaces dropped from a paste shift the caret left by as many characters.
            const removed = raw.length - parsed.length;

            pendingCaretRef.current =
                event.target.selectionStart === null
                    ? null
                    : Math.max(0, event.target.selectionStart - removed);
            onValueChange(parsed);
        }
    };

    const onInputBlur = (event: FocusEvent<HTMLInputElement>) => {
        if (!isBlurIgnored?.(event.relatedTarget)) {
            markTouched();
        }
        onBlur?.(event);
    };

    const isHero = variant === 'hero';
    const chipLabel = t('field.amount.currency', { code: currency });
    const chip =
        onCurrencyClick || renderCurrencyPicker ? (
            <button
                type="button"
                className={styles.chip}
                aria-label={chipLabel}
                aria-describedby={currencyDescribedBy}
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
                        ref={setInputRef}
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
                    {isHero ? (
                        (renderCurrencyPicker?.(chip) ?? chip)
                    ) : (
                        <span className={styles.inlineCode}>{currency}</span>
                    )}
                </FieldBox>
            )}
        </Field>
    );
};

export { AmountField, type AmountFieldProps };
