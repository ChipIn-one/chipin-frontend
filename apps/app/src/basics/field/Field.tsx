import { type ComponentPropsWithRef, type ReactNode, useId } from 'react';
import { CircleAlertIcon } from 'lucide-react';

import { cx } from 'helpers/cx';

import { hasError } from './useFieldError';

import styles from './Field.module.css';

/** md 48 (every phone field), dense 40 from md only (desktop toolbars), inline 44 (split rows). */
type FieldSize = 'md' | 'dense' | 'inline';

/**
 * `above` (default): label, control, then the hint row. `side` (desktop settings forms, GRP-066):
 * the label and the hint in a column on the left, the control and its error or counter on the
 * right; the hint stays while an error shows.
 */
type FieldLabelPlacement = 'above' | 'side';

/** What the control inside a `Field` takes: its id and the ids that describe it. */
interface FieldControlProps {
    id: string;
    'aria-describedby'?: string;
    'aria-invalid'?: true;
}

interface FieldProps {
    id?: string;
    /** Always a visible label above the control unless `isLabelHidden` (search, inline amounts). */
    label: ReactNode;
    isLabelHidden?: boolean;
    /** Where the label and the hint sit (see `FieldLabelPlacement`). */
    labelPlacement?: FieldLabelPlacement;
    /** A caption under the control (`side`: under the label); the error replaces it while shown. */
    hint?: ReactNode;
    /**
     * The ids of other texts that also describe the control (the reason a form is unavailable
     * offline, NET-006); they come first in its `aria-describedby`.
     */
    describedBy?: string;
    /** A caption at the end of the hint row ("12/60"). */
    counter?: ReactNode;
    /** The error to show now; the timing is the caller's (`useFieldError`). */
    error?: ReactNode;
    /**
     * `alert` (default) mounts the message with `role="alert"`; `polite` keeps an always-mounted
     * `aria-live="polite"` region, for a message that may be visible as the form opens.
     */
    errorLive?: 'alert' | 'polite';
    className?: string;
    children: (control: FieldControlProps) => ReactNode;
}

/** The id of a field's hint (while shown), for a control of the field it also describes. */
const fieldHintId = (controlId: string): string => `${controlId}-hint`;

/** Label above, the control, then the hint or the error with its icon (danger text) below. */
const Field = ({
    id,
    label,
    isLabelHidden = false,
    labelPlacement = 'above',
    describedBy: extraDescribedBy,
    hint,
    counter,
    error,
    errorLive = 'alert',
    className,
    children,
}: FieldProps) => {
    const isSide = labelPlacement === 'side';
    const generatedId = useId();
    const controlId = id ?? generatedId;
    const hintId = fieldHintId(controlId);
    const errorId = `${controlId}-error`;
    const isInvalid = hasError(error);
    const hasHint = hint !== undefined && hint !== null && hint !== '';
    // Beside the label the hint has its own place, so the error does not replace it.
    const isHintShown = hasHint && (isSide || !isInvalid);
    const describedBy = [extraDescribedBy, isHintShown && hintId, isInvalid && errorId]
        .filter(Boolean)
        .join(' ');
    const isAlertShown = isInvalid && errorLive === 'alert';
    const errorMessage = isInvalid && (
        <span className={styles.error}>
            <CircleAlertIcon className={styles.errorIcon} aria-hidden />
            {/* The id sits on the text itself, so `aria-describedby` names exactly the message. */}
            <span id={errorId}>{error}</span>
        </span>
    );

    const labelElement = (
        <label
            htmlFor={controlId}
            className={cx(styles.label, isLabelHidden && styles.labelHidden)}
        >
            {label}
        </label>
    );
    const hintElement = isHintShown && (
        <span id={hintId} className={styles.hint}>
            {hint}
        </span>
    );
    const alertElement = isAlertShown && <div role="alert">{errorMessage}</div>;
    const counterElement = counter !== undefined && (
        <span className={styles.counter}>{counter}</span>
    );
    // Outside the hint row: while empty it is `display: none`, so it adds no gap.
    const liveElement = errorLive === 'polite' && (
        <div className={styles.live} aria-live="polite" aria-atomic="true">
            {errorMessage}
        </div>
    );
    const control = children({
        id: controlId,
        'aria-describedby': describedBy || undefined,
        'aria-invalid': isInvalid || undefined,
    });

    if (isSide) {
        return (
            <div className={cx(styles.field, styles.side, className)}>
                <div className={styles.sideLabel}>
                    {labelElement}
                    {hintElement}
                </div>
                <div className={styles.sideControl}>
                    {control}
                    {(isAlertShown || counter !== undefined) && (
                        <div className={styles.hintRow}>
                            {alertElement}
                            {counterElement}
                        </div>
                    )}
                    {liveElement}
                </div>
            </div>
        );
    }

    return (
        <div className={cx(styles.field, className)}>
            {labelElement}

            {control}

            {(isHintShown || isAlertShown || counter !== undefined) && (
                <div className={styles.hintRow}>
                    {hintElement}
                    {alertElement}
                    {counterElement}
                </div>
            )}

            {liveElement}
        </div>
    );
};

interface FieldBoxProps extends ComponentPropsWithRef<'div'> {
    size?: FieldSize;
    shape?: 'default' | 'pill';
    isInvalid?: boolean;
    isDisabled?: boolean;
    isReadOnly?: boolean;
    isMultiline?: boolean;
}

const INTERACTIVE = 'input, textarea, select, button, a, label';

/**
 * The control box: 1 px field border, focus (accent 1.5 + ring), invalid, disabled, read-only.
 * A press on the box outside a control (its padding, an icon slot) focuses the inner input, as
 * the Radix `TextField.Root` did.
 */
const FieldBox = ({
    size = 'md',
    shape = 'default',
    isInvalid = false,
    isDisabled = false,
    isReadOnly = false,
    isMultiline = false,
    className,
    onPointerDown,
    ...props
}: FieldBoxProps) => (
    <div
        {...props}
        onPointerDown={event => {
            onPointerDown?.(event);
            const { target, currentTarget } = event;

            if (
                event.defaultPrevented ||
                !(target instanceof Element) ||
                target.closest(INTERACTIVE)
            ) {
                return;
            }
            const control = currentTarget.querySelector('input, textarea');

            if (control instanceof HTMLElement && !control.matches(':disabled')) {
                // Keep the press from moving the focus to the box (or blurring the input).
                event.preventDefault();
                control.focus();
            }
        }}
        className={cx(styles.box, className)}
        data-size={size}
        data-shape={shape}
        data-invalid={isInvalid || undefined}
        data-disabled={isDisabled || undefined}
        data-readonly={isReadOnly || undefined}
        data-multiline={isMultiline || undefined}
    />
);

/** The class of a native `input`/`textarea` inside a `FieldBox`. */
const FIELD_INPUT_CLASS = styles.input;

export {
    Field,
    FIELD_INPUT_CLASS,
    FieldBox,
    type FieldControlProps,
    fieldHintId,
    type FieldLabelPlacement,
    type FieldProps,
    type FieldSize,
};
