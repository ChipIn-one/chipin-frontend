import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Trash2Icon } from 'lucide-react';
import { afterEach, expect, test, vi } from 'vitest';

import { ConfirmSheet } from './ConfirmSheet';
import { emulatePhone, resetViewport } from './overlayTestUtils';

afterEach(resetViewport);

const renderConfirm = (onAction: () => void | Promise<void>, pending?: boolean) => {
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

test('a destructive confirm keeps Cancel and the action; the DOM (Tab) order is Cancel, then the action', () => {
    renderConfirm(vi.fn());

    // From sm Cancel sits left of the action, as in the DOM; on phone CSS draws the action first.
    const buttons = screen.getAllByRole('button');
    expect(buttons.map(button => button.textContent)).toEqual(['Cancel', 'Delete group']);
    expect(buttons[0]?.getAttribute('data-variant')).toBe('tertiary');
    expect(buttons[1]?.getAttribute('data-variant')).toBe('destructive');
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

test('a void action closes it at once without a pending prop; with one the consumer closes it', async () => {
    const user = userEvent.setup();
    const onOpenChange = renderConfirm(vi.fn());

    await user.click(screen.getByRole('button', { name: 'Delete group' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
});

test('a controlled pending prop with a void action keeps it open until the consumer closes it', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    const onOpenChange = renderConfirm(onAction, false);

    await user.click(screen.getByRole('button', { name: 'Delete group' }));

    expect(onAction).toHaveBeenCalledOnce();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeTruthy();
});

const OPEN_CONFIRM = 'Delete';

const ControlledConfirm = () => {
    const [isOpen, setIsOpen] = useState(false);

    return (
        <>
            <button type="button" onClick={() => setIsOpen(true)}>
                {OPEN_CONFIRM}
            </button>
            <ConfirmSheet
                open={isOpen}
                onOpenChange={setIsOpen}
                title="Delete Lisbon trip?"
                description="All expenses are removed."
                actionLabel="Delete group"
                onAction={vi.fn()}
            />
        </>
    );
};

test('Cancel returns the focus to what opened the confirm', async () => {
    const user = userEvent.setup();
    render(<ControlledConfirm />);
    const opener = screen.getByRole('button', { name: OPEN_CONFIRM });

    await user.click(opener);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(opener));
});

test('on a phone a dismissing swipe keeps the drag offset, so the exit starts where the finger let go', () => {
    emulatePhone();
    const onOpenChange = renderConfirm(vi.fn());
    const panel = screen.getByRole('alertdialog');
    const grabber = panel.querySelector('[aria-hidden="true"]');
    if (!grabber) {
        throw new Error('The confirm has no grabber');
    }

    fireEvent.pointerDown(grabber, { button: 0, pointerId: 1, clientY: 100 });
    fireEvent.pointerMove(grabber, { pointerId: 1, clientY: 300 });
    fireEvent.pointerUp(grabber, { pointerId: 1, clientY: 300 });

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(panel.style.getPropertyValue('--_drag-y')).toBe('200px');
});

test('#1076 a blocked confirm: the warning tile, Close instead of Cancel, the action disabled', () => {
    render(
        <ConfirmSheet
            open
            onOpenChange={vi.fn()}
            title="Settle up before leaving"
            description="You have debts here with people who aren't your friends in ChipIn."
            actionLabel="Leave group"
            icon={<Trash2Icon />}
            tileTone="warning"
            cancelLabel="Close"
            isActionDisabled
            onAction={vi.fn()}
        />,
    );

    const buttons = screen.getAllByRole('button');
    expect(buttons.map(button => button.textContent)).toEqual(['Close', 'Leave group']);
    expect(buttons[1]).toHaveProperty('disabled', true);
    expect(
        screen.getByRole('alertdialog').querySelector('[data-tone]')?.getAttribute('data-tone'),
    ).toBe('warning');
});
