import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { Dialog } from './Dialog';
import { nextTick } from './overlayTestUtils';

const OPEN = 'Open';
const BODY = 'Body';
const TOAST_ACTION = 'Toast action';
const OUTSIDE = 'Outside';

/** The scrim is the overlay element rendered right before the panel. */
const scrimOf = (panel: HTMLElement): Element => {
    const scrim = panel.previousElementSibling;
    if (!scrim) {
        throw new Error('The dialog has no scrim');
    }
    return scrim;
};

const renderDialog = (onOpenChange = vi.fn()) =>
    render(
        <Dialog
            title="New group"
            description="Name the group"
            size="form-lg"
            trigger={<button type="button">{OPEN}</button>}
            onOpenChange={onOpenChange}
        >
            <p>{BODY}</p>
        </Dialog>,
    );

test('opens from its trigger with the title and a translated close control, no Cancel', async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole('button', { name: 'Open' }));

    const dialog = screen.getByRole('dialog', { name: 'New group' });
    expect(dialog.getAttribute('data-size')).toBe('form-lg');
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(screen.getByText('Name the group')).toBeTruthy();
});

test('the close control closes it and the focus returns to the trigger', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    renderDialog(onOpenChange);
    const trigger = screen.getByRole('button', { name: 'Open' });

    await user.click(trigger);
    await user.click(screen.getByRole('button', { name: 'Close' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    await waitFor(() => expect(document.activeElement).toBe(trigger));
});

test('Escape and a press on the scrim close it', async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Open' }));
    await nextTick();
    fireEvent.pointerDown(scrimOf(screen.getByRole('dialog')));
    expect(screen.queryByRole('dialog')).toBeNull();
});

test('busy: the close control is disabled and Escape and the scrim do not close it', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
        <Dialog title="New group" open busy onOpenChange={onOpenChange}>
            <p>{BODY}</p>
        </Dialog>,
    );

    expect(screen.getByRole('button', { name: 'Close' })).toHaveProperty('disabled', true);
    await user.keyboard('{Escape}');
    await nextTick();
    fireEvent.pointerDown(scrimOf(screen.getByRole('dialog')));

    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'New group' })).toBeTruthy();
});

test('NET-003: a press on the top layer is not an outside press', async () => {
    const user = userEvent.setup();
    render(
        <>
            <div data-top-layer="">
                <button type="button">{TOAST_ACTION}</button>
            </div>
            <Dialog title="New group" trigger={<button type="button">{OPEN}</button>}>
                <p>{BODY}</p>
            </Dialog>
        </>,
    );

    await user.click(screen.getByRole('button', { name: 'Open' }));
    await nextTick();
    fireEvent.pointerDown(screen.getByText('Toast action'));

    expect(screen.getByRole('dialog', { name: 'New group' })).toBeTruthy();
});

test('focus stays trapped inside the open dialog', async () => {
    const user = userEvent.setup();
    render(
        <>
            <button type="button">{OUTSIDE}</button>
            <Dialog title="New group" trigger={<button type="button">{OPEN}</button>}>
                <input aria-label="Group name" />
            </Dialog>
        </>,
    );

    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.tab();
    await user.tab();
    await user.tab();

    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
});
