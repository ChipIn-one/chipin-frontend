import type { ReactNode } from 'react';

import { PickerRow, type PickerRowProps } from 'basics/list';

interface Props extends Omit<PickerRowProps, 'label' | 'leading' | 'value'> {
    icon?: ReactNode;
    title: string;
    value: string;
}

/**
 * The expense form's picker trigger (#1008): a `PickerRow` (leading, label, value, chevron) that
 * spreads the popover trigger's props and ref. Put it in a `List` with the other pickers.
 */
const ExpenseSearchSelectContent = ({ icon, title, value, ...pickerProps }: Props) => (
    <PickerRow {...pickerProps} leading={icon} label={title} value={value} />
);

export { ExpenseSearchSelectContent };
