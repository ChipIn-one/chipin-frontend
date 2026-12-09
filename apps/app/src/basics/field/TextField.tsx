import type { ComponentPropsWithRef, FocusEvent, ReactNode } from 'react';

import { cx } from 'helpers/cx';

import {
    Field,
    FIELD_INPUT_CLASS,
    FieldBox,
    type FieldLabelPlacement,
    type FieldSize,
} from './Field';
import { useFieldError } from './useFieldError';

import styles from './Field.module.css';

interface TextFieldProps extends Omit<
    ComponentPropsWithRef<'input'>,
    'id' | 'size' | 'children' | 'aria-invalid' | 'aria-describedby'
> {
    id?: string;
    label: ReactNode;
    isLabelHidden?: boolean;
    /** `side`: label and hint on the left, the control on the right (`Field`). */
    labelPlacement?: FieldLabelPlacement;
    /** Ids of other texts that describe the control (`Field` `describedBy`). */
    describedBy?: string;
    hint?: ReactNode;
    /** The validation message; shown after blur or a submit attempt (#1025). */
    error?: ReactNode;
    isSubmitAttempted?: boolean;
    /** Overrides the error timing (`true`: show now). */
    isErrorVisible?: boolean;
    errorLive?: 'alert' | 'polite';
    /** With `maxLength`, a "12/60" counter in the hint row (default on). */
    hasCounter?: boolean;
    size?: FieldSize;
    /** An icon (lucide, 20) or a control before the text. */
    leading?: ReactNode;
    /** A control or a unit after the text. */
    trailing?: ReactNode;
    /** Class of the field (label, control and hint). */
    className?: string;
    /** Class of the control box. */
    boxClassName?: string;
    /** Class of the native input. */
    inputClassName?: string;
}

/** One-line text field on `Field`: label above, 48 box, hint / counter / error below. */
const TextField = ({
    id,
    label,
    isLabelHidden,
    labelPlacement,
    describedBy,
    hint,
    error,
    isSubmitAttempted,
    isErrorVisible,
    errorLive,
    hasCounter = true,
    size = 'md',
    leading,
    trailing,
    className,
    boxClassName,
    inputClassName,
    maxLength,
    value,
    disabled,
    readOnly,
    onBlur,
    type = 'text',
    ...inputProps
}: TextFieldProps) => {
    const { visibleError, markTouched } = useFieldError({
        error,
        isSubmitAttempted,
        isErrorVisible,
    });
    const length = typeof value === 'string' ? value.length : 0;
    const counter =
        hasCounter && maxLength !== undefined && value !== undefined
            ? `${length}/${maxLength}`
            : undefined;

    const onInputBlur = (event: FocusEvent<HTMLInputElement>) => {
        markTouched();
        onBlur?.(event);
    };

    return (
        <Field
            id={id}
            label={label}
            isLabelHidden={isLabelHidden}
            labelPlacement={labelPlacement}
            describedBy={describedBy}
            hint={hint}
            counter={counter}
            error={visibleError}
            errorLive={errorLive}
            className={className}
        >
            {control => (
                <FieldBox
                    className={boxClassName}
                    size={size}
                    isInvalid={control['aria-invalid']}
                    isDisabled={disabled}
                    isReadOnly={readOnly}
                >
                    {leading && <span className={styles.slot}>{leading}</span>}
                    <input
                        {...inputProps}
                        {...control}
                        className={cx(FIELD_INPUT_CLASS, inputClassName)}
                        type={type}
                        value={value}
                        maxLength={maxLength}
                        disabled={disabled}
                        readOnly={readOnly}
                        onBlur={onInputBlur}
                    />
                    {trailing && <span className={styles.slot}>{trailing}</span>}
                </FieldBox>
            )}
        </Field>
    );
};

export { TextField, type TextFieldProps };
