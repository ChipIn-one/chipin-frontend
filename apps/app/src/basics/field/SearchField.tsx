import { type ComponentPropsWithRef, useId, useRef } from 'react';
import { SearchIcon, XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cx } from 'helpers/cx';

import { IconButton } from 'basics/buttons';

import { FIELD_INPUT_CLASS, FieldBox } from './Field';

import styles from './Field.module.css';

interface SearchFieldProps extends Omit<
    ComponentPropsWithRef<'input'>,
    'type' | 'value' | 'onChange' | 'size' | 'children' | 'aria-label' | 'defaultValue'
> {
    /** The translated name of the box (no visible label: the icon and this name name it). */
    label: string;
    value: string;
    onValueChange: (value: string) => void;
    /** Called after the clear button emptied the box (focus is back in the box). */
    onClear?: () => void;
    /** The clear button name; "Clear search" by default. */
    clearLabel?: string;
    /** Class of the 44 pill. */
    boxClassName?: string;
}

/** The 44 search pill: search icon, the text, a clear button (44 hit) while there is text. */
const SearchField = ({
    label,
    value,
    onValueChange,
    onClear,
    clearLabel,
    boxClassName,
    className,
    ref,
    id,
    ...inputProps
}: SearchFieldProps) => {
    const { t } = useTranslation('common');
    const generatedId = useId();
    const inputRef = useRef<HTMLInputElement | null>(null);
    const hasValue = value.length > 0;

    const setInputRef = (element: HTMLInputElement | null) => {
        inputRef.current = element;

        if (typeof ref === 'function') {
            ref(element);
        } else if (ref) {
            ref.current = element;
        }
    };

    const onClearClick = () => {
        inputRef.current?.focus();
        onValueChange('');
        onClear?.();
    };

    return (
        <FieldBox className={boxClassName} shape="pill" isDisabled={inputProps.disabled}>
            <span className={styles.slot} aria-hidden>
                <SearchIcon className={styles.slotIcon} />
            </span>
            <input
                {...inputProps}
                ref={setInputRef}
                id={id ?? generatedId}
                className={cx(FIELD_INPUT_CLASS, className)}
                type="text"
                enterKeyHint="search"
                autoComplete="off"
                aria-label={label}
                value={value}
                onChange={event => onValueChange(event.target.value)}
            />
            {hasValue && (
                <IconButton
                    aria-label={clearLabel ?? t('field.clearSearch')}
                    disabled={inputProps.disabled}
                    // Keep the focus in the box: a parent may close the search on blur.
                    onMouseDown={event => event.preventDefault()}
                    onClick={onClearClick}
                >
                    <XIcon />
                </IconButton>
            )}
        </FieldBox>
    );
};

export { SearchField, type SearchFieldProps };
