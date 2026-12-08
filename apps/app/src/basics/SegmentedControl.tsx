import { SegmentedControl as RadixSegmentedControl } from '@radix-ui/themes';
import type { ComponentProps, ReactNode } from 'react';

import { cx } from 'helpers/cx';

import styles from './SegmentedControl.module.css';

export interface SegmentedControlItem {
    value: string;
    label: ReactNode;
}

interface Props extends ComponentProps<typeof RadixSegmentedControl.Root> {
    items: SegmentedControlItem[];
    /** Take the container's width and shrink with it (equal-width cells, compact padding). */
    fill?: boolean;
}

/**
 * The DS segmented control (#1009, Comp-Inputs board): 40 high, 2-3 options; four or more go in a
 * radio list instead, except the four short split methods (`fill`, #469). Keyboard and roles come
 * from Radix (radio items; arrows move the focus, Enter or Space picks); `disabled` disables the
 * whole control.
 */
const SegmentedControl = ({ items, size = '3', fill = false, className, ...rootProps }: Props) => {
    const rootClassName = cx(styles.root, fill && styles.fill, className);

    return (
        <RadixSegmentedControl.Root {...rootProps} className={rootClassName} size={size}>
            {items.map(item => (
                <RadixSegmentedControl.Item key={item.value} value={item.value}>
                    {item.label}
                </RadixSegmentedControl.Item>
            ))}
        </RadixSegmentedControl.Root>
    );
};

export { SegmentedControl };
