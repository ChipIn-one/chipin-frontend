import type { ComponentPropsWithRef, FocusEvent, ReactNode } from 'react';

import { cx } from 'helpers/cx';

import { Field, FIELD_INPUT_CLASS, FieldBox, type FieldLabelPlacement } from './Field';
import { useFieldError } from './useFieldError';

import styles from './Field.module.css';

interface TextAreaProps extends Omit<
    ComponentPropsWithRef<'textarea'>,
    'id' | 'children' | 'aria-invalid' | 'aria-describedby'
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
    isErrorVisible?: boolean;
    errorLive?: 'alert' | 'polite';
    /** With `maxLength`, a "12/160" counter in the hint row (default on). */
    hasCounter?: boolean;
    className?: string;
    boxClassName?: string;
}

/** Several lines on `Field`: the same states as `TextField`, at least 96 high. */
const TextArea = ({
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
    className,
    boxClassName,
    maxLength,
    value,
    disabled,
    readOnly,
    onBlur,
    rows = 3,
    ...textareaProps
}: TextAreaProps) => {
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

    const onTextAreaBlur = (event: FocusEvent<HTMLTextAreaElement>) => {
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
                    isMultiline
                    isInvalid={control['aria-invalid']}
                    isDisabled={disabled}
                    isReadOnly={readOnly}
                >
                    <textarea
                        {...textareaProps}
                        {...control}
                        className={cx(FIELD_INPUT_CLASS, styles.textarea)}
                        rows={rows}
                        value={value}
                        maxLength={maxLength}
                        disabled={disabled}
                        readOnly={readOnly}
                        onBlur={onTextAreaBlur}
                    />
                </FieldBox>
            )}
        </Field>
    );
};

export { TextArea, type TextAreaProps };
