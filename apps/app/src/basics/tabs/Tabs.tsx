import { Tabs as TabsPrimitive } from 'radix-ui';
import type { ComponentPropsWithRef } from 'react';

import { cx } from 'helpers/cx';

import styles from './Tabs.module.css';

/** The Radix Tabs root: `value` / `defaultValue`, `onValueChange`; arrow keys move between tabs. */
const Tabs = ({ className, ...props }: ComponentPropsWithRef<typeof TabsPrimitive.Root>) => (
    <TabsPrimitive.Root {...props} className={cx(styles.root, className)} />
);

interface TabsListProps extends ComponentPropsWithRef<typeof TabsPrimitive.List> {
    /** The translated name of the tab set ("Group sections"). */
    'aria-label': string;
    /** Sticks under the top bar while the page scrolls (the group page). */
    sticky?: boolean;
}

/** The underline tab row: 44 high, tabs 24 apart, a hairline under the row. Max 3 on phone. */
const TabsList = ({ className, sticky = false, ...props }: TabsListProps) => (
    <TabsPrimitive.List
        {...props}
        className={cx(styles.list, className)}
        data-sticky={sticky || undefined}
    />
);

/** One tab: label role; active = primary text and a 2 px underline; focus ring on keyboard focus. */
const TabsTrigger = ({
    className,
    ...props
}: ComponentPropsWithRef<typeof TabsPrimitive.Trigger>) => (
    <TabsPrimitive.Trigger {...props} className={cx(styles.trigger, className)} />
);

/** The panel of one tab, named by its tab. */
const TabsContent = ({
    className,
    ...props
}: ComponentPropsWithRef<typeof TabsPrimitive.Content>) => (
    <TabsPrimitive.Content {...props} className={cx(styles.content, className)} />
);

export { Tabs, TabsContent, TabsList, type TabsListProps, TabsTrigger };
