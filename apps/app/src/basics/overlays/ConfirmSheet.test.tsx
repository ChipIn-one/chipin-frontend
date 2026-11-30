import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Trash2Icon } from 'lucide-react';
import { expect, test, vi } from 'vitest';

import { ConfirmSheet } from './ConfirmSheet';

const renderConfirm = (onAction: () => void | Promise<void>, pending = false) => {
    const onOpenChange = vi.fn();
    render(
        <ConfirmSheet
            open
            onOpenChange={onOpenChange}
            title="Delete Lisbon trip?"
            description="All expenses are removed. You can't undo this."
            actionLabel="Delete group"
            icon={<Trash2Icon />}
            onAction={onAction}
            pending={pending}
        />,
    );
    return onOpenChange;
};

const scrimOf = (panel: HTMLElement): Element => {
    const scrim = panel.previousElementSibling;
    if (!scrim) {
        throw new Error('The confirm has no scrim');
    }
    return scrim;
};

test('a destructive confirm keeps Cancel and the action, destructive first', () => {
    renderConfirm(vi.fn());

    const buttons = screen.getAllByRole('button');
    expect(buttons.map(button => button.textContent)).toEqual(['Delete group', 'Cancel']);
    expect(buttons[0]?.getAttribute('data-variant')).toBe('destructive');
    expect(buttons[1]?.getAttribute('data-variant')).toBe('tertiary');
    expect(screen.getByRole('alertdialog', { name: 'Delete Lisbon trip?' })).toBeTruthy();
});

test('pending: the action is loading, Cancel is disabled, Escape and the scrim do not dismiss', async () => {
    const user = userEvent.setup();
    let finish = () => undefined as void;
    const action = new Promise<void>(resolve => {
        finish = resolve;
    });
    const onOpenChange = renderConfirm(() => action);

    await user.click(screen.getByRole('button', { name: 'Delete group' }));

    const panel = screen.getByRole('alertdialog');
    expect(panel.getAttribute('aria-busy')).toBe('true');
    expect(screen.getByRole('button', { name: 'Delete group' }).getAttribute('aria-busy')).toBe(
        'true',
    );
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveProperty('disabled', true);

    await user.keyboard('{Escape}');
    fireEvent.click(scrimOf(panel));
    expect(onOpenChange).not.toHaveBeenCalled();

    finish();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
});

test('the pending prop blocks dismissal too', async () => {
    const user = userEvent.setup();
    const onOpenChange = renderConfirm(vi.fn(), true);

    await user.keyboard('{Escape}');
    fireEvent.click(scrimOf(screen.getByRole('alertdialog')));

    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveProperty('disabled', true);
});

test('idle: the scrim and Cancel dismiss it; a rejected action keeps it open', async () => {
    const user = userEvent.setup();
    const onOpenChange = renderConfirm(() => Promise.reject(new Error('failed')));

    await user.click(screen.getByRole('button', { name: 'Delete group' }));
    await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Cancel' })).toHaveProperty('disabled', false),
    );
    expect(onOpenChange).not.toHaveBeenCalled();

    fireEvent.click(scrimOf(screen.getByRole('alertdialog')));
    expect(onOpenChange).toHaveBeenCalledWith(false);
});

const NEW_OWNER = 'New owner';

test('extra content sits under the consequence; a disabled action never runs, Cancel still works', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    const onOpenChange = vi.fn();
    render(
        <ConfirmSheet
            open
            onOpenChange={onOpenChange}
            title="Leave Lisbon trip?"
            description="Pick the new owner first."
            actionLabel="Leave group"
            onAction={onAction}
            isActionDisabled
        >
            <p>{NEW_OWNER}</p>
        </ConfirmSheet>,
    );

    expect(screen.getByText(NEW_OWNER)).toBeTruthy();
    const action = screen.getByRole('button', { name: 'Leave group' });
    expect(action).toHaveProperty('disabled', true);
    fireEvent.click(action);
    expect(onAction).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
});
