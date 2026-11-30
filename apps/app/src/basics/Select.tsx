import { Flex, Select as RadixSelect } from '@radix-ui/themes';
import { Select as SelectPrimitive } from 'radix-ui';
import type { ReactNode } from 'react';

import { PickerRow } from './list';

type RadixSelectRootProps = React.ComponentProps<typeof RadixSelect.Root>;
type RadixSelectTriggerProps = React.ComponentProps<typeof RadixSelect.Trigger>;
type RadixSelectContentProps = React.ComponentProps<typeof RadixSelect.Content>;

export interface SelectItem {
    value: string;
    label: ReactNode;
    isDisabled?: boolean;
}

interface RenderItemContext {
    isSelected: boolean;
}

interface Props {
    items: SelectItem[];
    value: string;
    onChange: (value: string) => void;
    size?: RadixSelectRootProps['size'];
    placeholder?: string;
    triggerVariant?: RadixSelectTriggerProps['variant'];
    triggerColor?: RadixSelectTriggerProps['color'];
    triggerRadius?: RadixSelectTriggerProps['radius'];
    contentVariant?: RadixSelectContentProps['variant'];
    contentColor?: RadixSelectContentProps['color'];
    isContentHighContrast?: RadixSelectContentProps['highContrast'];
    renderValue?: (item: SelectItem | undefined) => ReactNode;
    renderItem?: (item: SelectItem, context: RenderItemContext) => ReactNode;
    /**
     * `default` is the Radix select trigger; `picker` is a `PickerRow` (label, value, chevron) for
     * a row of a `List` (#1008). The `trigger*` look props apply only to `default`.
     */
    trigger?: 'default' | 'picker';
    /** The picker row's label; its accessible name together with the value. */
    pickerLabel?: ReactNode;
    /** The picker row's 32 icon tile or avatar. */
    pickerLeading?: ReactNode;
    /** The picker row's invalid state: danger value and `aria-invalid`. */
    isInvalid?: boolean;
    isDisabled?: boolean;
}

/** The gap between a picker row and its open list, in px. */
const PICKER_SIDE_OFFSET = 4;

const Select = ({
    items,
    value,
    onChange,
    size = '2',
    placeholder,
    triggerVariant,
    triggerColor,
    triggerRadius,
    contentVariant,
    contentColor,
    isContentHighContrast,
    renderValue,
    renderItem,
    trigger = 'default',
    pickerLabel,
    pickerLeading,
    isInvalid = false,
    isDisabled = false,
}: Props) => {
    const selectedItem = items.find(item => item.value === value);
    const shownValue = renderValue ? renderValue(selectedItem) : selectedItem?.label;

    return (
        <RadixSelect.Root size={size} value={value} onValueChange={onChange} disabled={isDisabled}>
            {trigger === 'picker' ? (
                <SelectPrimitive.Trigger asChild>
                    <PickerRow
                        label={pickerLabel}
                        leading={pickerLeading}
                        value={shownValue}
                        placeholder={placeholder}
                        isInvalid={isInvalid}
                    />
                </SelectPrimitive.Trigger>
            ) : (
                <RadixSelect.Trigger
                    placeholder={placeholder}
                    variant={triggerVariant}
                    color={triggerColor}
                    radius={triggerRadius}
                >
                    {shownValue}
                </RadixSelect.Trigger>
            )}

            <RadixSelect.Content
                variant={contentVariant}
                color={contentColor}
                highContrast={isContentHighContrast}
                // The item-aligned position needs a `Select.Value` in the trigger, which a picker
                // row does not have: the picker opens its list as a popover under the row.
                position={trigger === 'picker' ? 'popper' : undefined}
                sideOffset={trigger === 'picker' ? PICKER_SIDE_OFFSET : undefined}
            >
                {items.map(item => {
                    const isSelectedItem = item.value === value;
                    const itemContent = renderItem
                        ? renderItem(item, { isSelected: isSelectedItem })
                        : item.label;

                    return (
                        <RadixSelect.Item
                            key={item.value}
                            value={item.value}
                            disabled={item.isDisabled}
                        >
                            <Flex align="center" gap="2" minWidth="0">
                                {itemContent}
                            </Flex>
                        </RadixSelect.Item>
                    );
                })}
            </RadixSelect.Content>
        </RadixSelect.Root>
    );
};

export { Select };
