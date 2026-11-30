import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';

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

    expect(onEdit).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).toBeNull();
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

    expect(onDelete).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).toBeNull();
});
