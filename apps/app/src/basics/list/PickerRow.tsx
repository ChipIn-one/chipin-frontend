import { type ComponentPropsWithRef, type ReactNode, useId } from 'react';
import { Spinner } from '@radix-ui/themes';

import { ListRow } from './ListRow';
import { RowValue } from './RowParts';

interface PickerRowProps extends Omit<
    ComponentPropsWithRef<'button'>,
    'children' | 'value' | 'title'
> {
    /** A 32 icon tile or avatar. */
    leading?: ReactNode;
    /** What is picked ("Paid by", "Category"). */
    label: ReactNode;
    /** The picked value; `placeholder` when nothing is picked. */
    value?: ReactNode;
    placeholder?: ReactNode;
    /** Danger value text and `aria-invalid`; the message goes under the list. */
    isInvalid?: boolean;
    /** Shows a spinner in place of the value; the row is disabled until it loads. */
    isLoading?: boolean;
}

/**
 * A row that opens a picker (#1008): leading, label, value, chevron; 48 high. It is a `button`
 * that spreads every prop and the `ref`, so it works as the `asChild` trigger of a Radix
 * `Select.Trigger` or `Popover.Trigger` (`SearchSelect`). On phone it replaces the select
 * trigger; the popover stays until the Sheet lands (#1010).
 */
const PickerRow = ({
    leading,
    label,
    value,
    placeholder,
    isInvalid = false,
    isLoading = false,
    disabled,
    ...buttonProps
}: PickerRowProps) => {
    const labelId = useId();
    const valueId = useId();
    const shownValue = value !== undefined && value !== null && value !== '' ? value : placeholder;
    // A Select trigger is a `combobox`, which takes no name from its content: name it by the
    // label and the value, unless the caller names it.
    const isNamedByCaller =
        buttonProps['aria-label'] !== undefined || buttonProps['aria-labelledby'] !== undefined;

    return (
        <ListRow
            {...buttonProps}
            as="button"
            height="single"
            titleWeight="regular"
            leading={leading}
            title={<span id={labelId}>{label}</span>}
            disabled={disabled || isLoading}
            aria-labelledby={
                isNamedByCaller ? buttonProps['aria-labelledby'] : `${labelId} ${valueId}`
            }
            aria-invalid={isInvalid || undefined}
            aria-busy={isLoading || undefined}
            trailing={
                <RowValue hasChevron isInvalid={isInvalid}>
                    <span id={valueId}>{isLoading ? <Spinner size="1" /> : shownValue}</span>
                </RowValue>
            }
        />
    );
};

export { PickerRow, type PickerRowProps };
