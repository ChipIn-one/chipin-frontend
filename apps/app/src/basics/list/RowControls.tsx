import { CheckIcon } from 'lucide-react';
import type { ComponentPropsWithRef } from 'react';

import { cx } from 'helpers/cx';

import { useListRowContext } from './rowContext';

import styles from './RowControls.module.css';

type InputProps = Omit<
    ComponentPropsWithRef<'input'>,
    'type' | 'checked' | 'onChange' | 'children'
>;

interface ToggleProps extends InputProps {
    checked: boolean;
    onCheckedChange?: (checked: boolean) => void;
}

interface SwitchProps extends ToggleProps {
    /** `accent` by default; `solo` for a Solo setting (the Solo mode colour when on). */
    tone?: 'accent' | 'solo';
}

interface RadioProps extends InputProps {
    checked: boolean;
    /** The radio group: every row of one choice has the same `name`. */
    name: string;
    value: string;
    onChecked?: (value: string) => void;
}

/**
 * The name and description come from the enclosing `ListRow` (its title and secondary line), so
 * the row, a `label`, is the tap target and the control reads "Title, description, state".
 */
const useRowInputProps = (disabled: boolean | undefined) => {
    const row = useListRowContext();

    return {
        'aria-labelledby': row?.titleId,
        'aria-describedby': row?.descriptionId,
        disabled: disabled ?? row?.isDisabled,
    };
};

/** Trailing checkbox of a `ListRow as="label"`: a native checkbox under a 22 box. */
const RowCheckbox = ({
    checked,
    onCheckedChange,
    disabled,
    className,
    ...inputProps
}: ToggleProps) => {
    const rowInputProps = useRowInputProps(disabled);

    return (
        <span className={cx(styles.control, className)}>
            <input
                {...rowInputProps}
                {...inputProps}
                className={styles.input}
                type="checkbox"
                checked={checked}
                onChange={event => onCheckedChange?.(event.target.checked)}
            />
            <span className={styles.checkbox} aria-hidden="true">
                <CheckIcon className={styles.checkIcon} size={16} strokeWidth={3} />
            </span>
        </span>
    );
};

/** Trailing radio of a `ListRow as="label"`: the circle sits at the row end (RadioListTile, trailing). */
const RowRadio = ({
    checked,
    name,
    value,
    onChecked,
    disabled,
    className,
    ...inputProps
}: RadioProps) => {
    const rowInputProps = useRowInputProps(disabled);

    return (
        <span className={cx(styles.control, className)}>
            <input
                {...rowInputProps}
                {...inputProps}
                className={styles.input}
                type="radio"
                name={name}
                value={value}
                checked={checked}
                onChange={event => {
                    if (event.target.checked) {
                        onChecked?.(value);
                    }
                }}
            />
            <span className={styles.radio} aria-hidden="true" />
        </span>
    );
};

/** Trailing switch of a `ListRow as="label"`: 44 x 26, accent (or solo) when on, no thumb icon. */
const RowSwitch = ({
    checked,
    onCheckedChange,
    tone = 'accent',
    disabled,
    className,
    ...inputProps
}: SwitchProps) => {
    const rowInputProps = useRowInputProps(disabled);

    return (
        <span className={cx(styles.control, className)}>
            <input
                {...rowInputProps}
                {...inputProps}
                className={styles.input}
                type="checkbox"
                role="switch"
                aria-checked={checked}
                checked={checked}
                onChange={event => onCheckedChange?.(event.target.checked)}
            />
            <span
                className={cx(styles.switch, tone === 'solo' && styles.switchSolo)}
                aria-hidden="true"
                data-tone={tone}
            />
        </span>
    );
};

export { RowCheckbox, RowRadio, RowSwitch };
