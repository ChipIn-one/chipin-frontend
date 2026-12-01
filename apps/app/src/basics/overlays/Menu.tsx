import { Fragment, type ReactElement, type ReactNode, useRef, useState } from 'react';
import { Theme } from '@radix-ui/themes';
import { DropdownMenu as DropdownMenuPrimitive } from 'radix-ui';

import { useIsBelowSm } from './overlayBehavior';
import { useBackDismiss } from './overlayHistory';
import { Sheet } from './Sheet';

import styles from './Menu.module.css';

interface MenuItem {
    value: string;
    label: string;
    /** A lucide icon before the label. */
    icon?: ReactNode;
    /**
     * Runs after the menu has closed and the focus is back on its trigger, so a ConfirmSheet it
     * opens returns the focus there too.
     */
    onSelect: () => void;
    /** danger: a destructive entry (last, after a divider); it opens a ConfirmSheet, never acts. */
    tone?: 'danger';
    isDisabled?: boolean;
    /** A caption under the label: why the item is disabled (KB NET-006 "connection required"). */
    hint?: string;
    /** A divider above this item (desktop popover only; the phone sheet has none). */
    separatorBefore?: boolean;
}

interface MenuProps {
    /** The visible button that opens the menu (a named `IconButton`); never right-click only. */
    trigger: ReactElement;
    /** The phone sheet's title ("Lisbon trip"); the popover is named by its trigger. */
    title: string;
    items: MenuItem[];
    /** The popover's alignment to its trigger from `sm`. */
    align?: 'start' | 'center' | 'end';
}

/** The label, with its hint under it when there is one. */
const itemContent = ({ label, hint }: MenuItem): ReactNode =>
    hint === undefined ? (
        label
    ) : (
        <span className={styles.itemText}>
            <span>{label}</span>
            <span className={styles.hint}>{hint}</span>
        </span>
    );

/** The picked item's action, run once the menu has closed and the focus is on its trigger. */
const usePendingSelect = () => {
    const pending = useRef<(() => void) | null>(null);

    const run = () => {
        const select = pending.current;
        pending.current = null;
        select?.();
    };

    return { pending, run };
};

/** Phone: the items as 48 rows in a Sheet; the scrim or close dismisses it (no Cancel row). */
const MenuSheet = ({ trigger, title, items }: MenuProps) => {
    const [isOpen, setIsOpen] = useState(false);
    const select = usePendingSelect();

    return (
        <Sheet
            trigger={trigger}
            title={title}
            open={isOpen}
            onOpenChange={setIsOpen}
            onAfterClose={select.run}
        >
            <div className={styles.sheetList}>
                {items.map(item => (
                    <button
                        key={item.value}
                        type="button"
                        className={styles.sheetItem}
                        data-tone={item.tone}
                        disabled={item.isDisabled}
                        data-has-hint={item.hint === undefined ? undefined : true}
                        onClick={() => {
                            select.pending.current = item.onSelect;
                            setIsOpen(false);
                        }}
                    >
                        {item.icon}
                        {itemContent(item)}
                    </button>
                ))}
            </div>
        </Sheet>
    );
};

/** From `sm`: a 240 popover, items 44, elevation 2, a divider before the danger items. */
const MenuPopover = ({ trigger, items, align = 'end' }: MenuProps) => {
    const triggerRef = useRef<HTMLButtonElement>(null);
    const select = usePendingSelect();
    const [isOpen, setIsOpen] = useState(false);
    // System Back closes the popover (OVL-001); the phone Sheet has its own.
    useBackDismiss(isOpen, () => setIsOpen(false));

    return (
        <DropdownMenuPrimitive.Root open={isOpen} onOpenChange={setIsOpen}>
            <DropdownMenuPrimitive.Trigger asChild ref={triggerRef}>
                {trigger}
            </DropdownMenuPrimitive.Trigger>
            <DropdownMenuPrimitive.Portal>
                <Theme asChild>
                    <DropdownMenuPrimitive.Content
                        className={styles.popover}
                        align={align}
                        sideOffset={4}
                        collisionPadding={16}
                        onCloseAutoFocus={event => {
                            if (!select.pending.current) {
                                return;
                            }
                            // An item was picked: focus the trigger first, then run its action.
                            event.preventDefault();
                            triggerRef.current?.focus();
                            select.run();
                        }}
                    >
                        {items.map(item => (
                            <Fragment key={item.value}>
                                {item.separatorBefore && (
                                    <DropdownMenuPrimitive.Separator className={styles.separator} />
                                )}
                                <DropdownMenuPrimitive.Item
                                    className={styles.popoverItem}
                                    data-tone={item.tone}
                                    disabled={item.isDisabled}
                                    data-has-hint={item.hint === undefined ? undefined : true}
                                    onSelect={() => {
                                        select.pending.current = item.onSelect;
                                    }}
                                >
                                    {item.icon}
                                    {itemContent(item)}
                                </DropdownMenuPrimitive.Item>
                            </Fragment>
                        ))}
                    </DropdownMenuPrimitive.Content>
                </Theme>
            </DropdownMenuPrimitive.Portal>
        </DropdownMenuPrimitive.Root>
    );
};

/**
 * A menu of actions (Comp-Overlays: Menu), always opened by a visible button: an action sheet on
 * phone, a popover from `sm`. The tree differs (Sheet vs Radix DropdownMenu), so it follows the
 * `sm` media query.
 */
const Menu = (props: MenuProps) =>
    useIsBelowSm() ? <MenuSheet {...props} /> : <MenuPopover {...props} />;

export { Menu, type MenuItem, type MenuProps };
