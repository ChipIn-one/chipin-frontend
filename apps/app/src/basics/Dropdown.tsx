import { type ReactNode, useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { DropdownMenu, Flex, Text } from '@radix-ui/themes';

import { useBackDismiss } from 'basics/overlays';

import styles from './Dropdown.module.css';

type ContentProps = React.ComponentProps<typeof DropdownMenu.Content>;
type ItemColor = React.ComponentProps<typeof DropdownMenu.Item>['color'];

export interface DropdownMenuItem {
    value: string;
    label: ReactNode;
    icon?: ReactNode;
    onSelect?: () => void;
    isDisabled?: boolean;
    color?: ItemColor;
    /** A small grey caption under the label (why the item is disabled, for example). */
    hint?: ReactNode;
}

const itemLabel = ({ label, hint }: DropdownMenuItem): ReactNode =>
    hint === undefined ? (
        label
    ) : (
        <Flex direction="column" py="1">
            <span>{label}</span>
            <Text size="1" color={PROP_COLOR.neutral}>
                {hint}
            </Text>
        </Flex>
    );

export interface DropdownMenuSection {
    label?: ReactNode;
    items: DropdownMenuItem[];
    value?: string;
    onValueChange?: (value: string) => void;
}

interface Props {
    items?: DropdownMenuItem[];
    sections?: DropdownMenuSection[];
    trigger: ReactNode;
    value?: string;
    defaultValue?: string;
    onValueChange?: (value: string) => void;
    side?: ContentProps['side'];
    align?: ContentProps['align'];
}

const Dropdown = ({
    items,
    sections,
    trigger,
    value,
    defaultValue,
    onValueChange,
    side,
    align,
}: Props) => {
    const [internalValue, setInternalValue] = useState(defaultValue ?? '');
    const [isOpen, setIsOpen] = useState(false);
    // System Back closes the open menu (OVL-001).
    useBackDismiss(isOpen, () => setIsOpen(false));

    const isSelectable =
        value !== undefined || defaultValue !== undefined || onValueChange !== undefined;

    const activeValue = value ?? internalValue;

    const handleSelect = (itemValue: string) => {
        setInternalValue(itemValue);
        onValueChange?.(itemValue);
    };

    const renderItem = (item: DropdownMenuItem) => {
        const isActive = isSelectable && activeValue === item.value;

        return (
            <DropdownMenu.Item
                key={item.value}
                disabled={item.isDisabled}
                color={isActive ? PROP_COLOR.accent : item.color}
                className={item.hint === undefined ? undefined : styles.withHint}
                onSelect={() => {
                    item.onSelect?.();
                    if (isSelectable) {
                        handleSelect(item.value);
                    }
                }}
            >
                {item.icon}
                {itemLabel(item)}
            </DropdownMenu.Item>
        );
    };

    const renderRadioItem = (item: DropdownMenuItem, selectedValue?: string) => (
        <DropdownMenu.RadioItem
            key={item.value}
            value={item.value}
            disabled={item.isDisabled}
            color={selectedValue === item.value ? PROP_COLOR.accent : item.color}
            className={item.hint === undefined ? undefined : styles.withHint}
            onSelect={item.onSelect}
        >
            {item.icon}
            {itemLabel(item)}
        </DropdownMenu.RadioItem>
    );

    const renderContent = () => {
        if (sections) {
            return sections.flatMap((section, index) => {
                const nodes: ReactNode[] = [];
                if (index > 0) {
                    nodes.push(<DropdownMenu.Separator key={`sep-${index}`} />);
                }
                if (section.label) {
                    nodes.push(
                        <DropdownMenu.Label key={`label-${index}`}>
                            {section.label}
                        </DropdownMenu.Label>,
                    );
                }
                if (section.value !== undefined || section.onValueChange !== undefined) {
                    nodes.push(
                        <DropdownMenu.RadioGroup
                            key={`radio-${index}`}
                            value={section.value}
                            onValueChange={section.onValueChange}
                        >
                            {section.items.map(item => renderRadioItem(item, section.value))}
                        </DropdownMenu.RadioGroup>,
                    );
                } else {
                    section.items.forEach(item => nodes.push(renderItem(item)));
                }
                return nodes;
            });
        }

        return items?.map(item => renderItem(item));
    };

    return (
        <DropdownMenu.Root open={isOpen} onOpenChange={setIsOpen}>
            <DropdownMenu.Trigger>{trigger}</DropdownMenu.Trigger>
            <DropdownMenu.Content side={side} align={align}>
                {renderContent()}
            </DropdownMenu.Content>
        </DropdownMenu.Root>
    );
};

export { Dropdown };
