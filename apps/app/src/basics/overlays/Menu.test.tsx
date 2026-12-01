import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';

import { ConfirmSheet } from './ConfirmSheet';
import { Menu, type MenuItem } from './Menu';
import { emulatePhone, resetViewport } from './overlayTestUtils';

const MORE = '...';

afterEach(resetViewport);

const renderMenu = (onEdit: () => void, onDelete: () => void) => {
    const items: MenuItem[] = [
        { value: 'edit', label: 'Edit group', onSelect: onEdit },
        {
            value: 'delete',
            label: 'Delete group',
            onSelect: onDelete,
            tone: 'danger',
            separatorBefore: true,
        },
    ];
    render(
        <Menu
            title="Lisbon trip"
            items={items}
            trigger={
                <button type="button" aria-label="Group actions">
                    {MORE}
                </button>
            }
        />,
    );
};

test('from sm the menu is a popover opened by its visible button', async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    renderMenu(onEdit, vi.fn());

    await user.click(screen.getByRole('button', { name: 'Group actions' }));

    expect(screen.getByRole('menu', { name: 'Group actions' })).toBeTruthy();
    expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual([
        'Edit group',
        'Delete group',
    ]);
    await user.click(screen.getByRole('menuitem', { name: 'Edit group' }));

    expect(screen.queryByRole('menu')).toBeNull();
    await waitFor(() => expect(onEdit).toHaveBeenCalledOnce());
});

test('on a phone the menu is an action sheet with a close control and no Cancel row', async () => {
    emulatePhone();
    const user = userEvent.setup();
    const onDelete = vi.fn();
    renderMenu(vi.fn(), onDelete);

    await user.click(screen.getByRole('button', { name: 'Group actions' }));

    expect(screen.getByRole('dialog', { name: 'Lisbon trip' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Delete group' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(onDelete).toHaveBeenCalledOnce());
});

/** A danger item opens a ConfirmSheet, as a group menu does. */
const MenuWithConfirm = () => {
    const [isConfirming, setIsConfirming] = useState(false);

    return (
        <>
            <Menu
                title="Lisbon trip"
                items={[
                    {
                        value: 'delete',
                        label: 'Delete group',
                        onSelect: () => setIsConfirming(true),
                        tone: 'danger',
                    },
                ]}
                trigger={
                    <button type="button" aria-label="Group actions">
                        {MORE}
                    </button>
                }
            />
            <ConfirmSheet
                open={isConfirming}
                onOpenChange={setIsConfirming}
                title="Delete Lisbon trip?"
                description="All expenses are removed."
                actionLabel="Delete group"
                onAction={vi.fn()}
            />
        </>
    );
};

const cancelConfirmFromMenu = async (itemRole: 'menuitem' | 'button') => {
    const user = userEvent.setup();
    render(<MenuWithConfirm />);
    const trigger = screen.getByRole('button', { name: 'Group actions' });

    await user.click(trigger);
    await user.click(screen.getByRole(itemRole, { name: 'Delete group' }));
    await screen.findByRole('alertdialog', { name: 'Delete Lisbon trip?' });
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(trigger));
};

test('from sm a danger item opens its confirm; Cancel returns the focus to the menu trigger', () =>
    cancelConfirmFromMenu('menuitem'));

test('on a phone a danger item opens its confirm; Cancel returns the focus to the menu trigger', () => {
    emulatePhone();
    return cancelConfirmFromMenu('button');
});

test('a disabled item shows its hint under the label in the popover and the phone sheet', async () => {
    const user = userEvent.setup();
    const items: MenuItem[] = [
        {
            value: 'edit',
            label: 'Edit group',
            onSelect: vi.fn(),
            isDisabled: true,
            hint: 'An internet connection is required',
        },
    ];
    const trigger = (
        <button type="button" aria-label="Group actions">
            {MORE}
        </button>
    );
    const { unmount } = render(<Menu title="Lisbon trip" items={items} trigger={trigger} />);

    await user.click(screen.getByRole('button', { name: 'Group actions' }));
    const item = await screen.findByRole('menuitem', { name: /Edit group/ });

    expect(item.getAttribute('aria-disabled')).toBe('true');
    expect(item.textContent).toBe('Edit groupAn internet connection is required');
    unmount();

    emulatePhone();
    render(<Menu title="Lisbon trip" items={items} trigger={trigger} />);
    await user.click(screen.getByRole('button', { name: 'Group actions' }));
    const row = await screen.findByRole('button', { name: /Edit group/ });

    expect(row).toHaveProperty('disabled', true);
    expect(row.textContent).toContain('An internet connection is required');
});
