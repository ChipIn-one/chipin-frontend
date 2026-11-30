import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';

import { OverlayScroll } from './OverlayShell';
import { emulatePhone, nextTick, resetViewport } from './overlayTestUtils';
import { Sheet } from './Sheet';
import { StickyActionBar } from './StickyActionBar';

const ROWS = 'Rows';
const RECORD = 'Record';

afterEach(resetViewport);

const ControlledSheet = ({
    dirty = false,
    onOpenChange,
}: {
    dirty?: boolean;
    onOpenChange: (open: boolean) => void;
}) => {
    const [isOpen, setIsOpen] = useState(true);

    return (
        <Sheet
            title="Paid by"
            open={isOpen}
            dirty={dirty}
            onOpenChange={open => {
                setIsOpen(open);
                onOpenChange(open);
            }}
        >
            <p>{ROWS}</p>
        </Sheet>
    );
};

const swipeDown = (element: Element, distance: number) => {
    fireEvent.pointerDown(element, { button: 0, pointerId: 1, clientY: 100 });
    fireEvent.pointerMove(element, { pointerId: 1, clientY: 100 + distance });
    fireEvent.pointerUp(element, { pointerId: 1, clientY: 100 + distance });
};

const grabberOf = (dialog: HTMLElement): Element => {
    const grabber = dialog.firstElementChild;
    if (!grabber) {
        throw new Error('The sheet has no grabber');
    }
    return grabber;
};

test('a dirty sheet asks to discard on close, and Cancel keeps it open', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<ControlledSheet dirty onOpenChange={onOpenChange} />);

    await user.click(screen.getByRole('button', { name: 'Close' }));

    expect(screen.getByRole('alertdialog', { name: 'Discard changes?' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Paid by' })).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalled();
});

test('Discard closes a dirty sheet', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<ControlledSheet dirty onOpenChange={onOpenChange} />);

    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Discard' }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
});

test('on a phone a swipe down on the grabber dismisses the sheet; a short one does not', () => {
    emulatePhone();
    const onOpenChange = vi.fn();
    render(<ControlledSheet onOpenChange={onOpenChange} />);
    const grabber = grabberOf(screen.getByRole('dialog'));

    swipeDown(grabber, 20);
    expect(onOpenChange).not.toHaveBeenCalled();

    swipeDown(grabber, 200);
    expect(onOpenChange).toHaveBeenCalledWith(false);
});

test('on a phone a swipe down on a dirty sheet asks to discard', () => {
    emulatePhone();
    const onOpenChange = vi.fn();
    render(<ControlledSheet dirty onOpenChange={onOpenChange} />);

    swipeDown(grabberOf(screen.getByRole('dialog')), 200);

    expect(screen.getByRole('alertdialog', { name: 'Discard changes?' })).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalled();
});

test('from sm the grabber does not swipe (the sheet is a dialog)', () => {
    const onOpenChange = vi.fn();
    render(<ControlledSheet onOpenChange={onOpenChange} />);

    swipeDown(grabberOf(screen.getByRole('dialog')), 200);

    expect(onOpenChange).not.toHaveBeenCalled();
});

test('a step shows Back before the title; ownBody children lay out the body and the bar themselves', async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    render(
        <Sheet title="Settle up" open onBack={onBack} ownBody>
            <OverlayScroll>
                <p>{ROWS}</p>
            </OverlayScroll>
            <StickyActionBar primary={<button type="button">{RECORD}</button>} />
        </Sheet>,
    );

    const dialog = screen.getByRole('dialog', { name: 'Settle up' });
    const scroll = screen.getByText(ROWS).parentElement;
    // The body and the bar are the panel's own children, the body first.
    expect(scroll?.parentElement).toBe(dialog);
    expect(scroll?.nextElementSibling?.contains(screen.getByRole('button', { name: RECORD }))).toBe(
        true,
    );

    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledOnce();
});

test('closed from outside while asking to discard, the next open does not ask at once', async () => {
    const user = userEvent.setup();
    const renderSheet = (open: boolean) => (
        <Sheet title="Paid by" open={open} dirty onOpenChange={vi.fn()}>
            <p>{ROWS}</p>
        </Sheet>
    );
    const { rerender } = render(renderSheet(true));

    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('alertdialog', { name: 'Discard changes?' })).toBeTruthy();

    rerender(renderSheet(false));
    expect(screen.queryByRole('alertdialog')).toBeNull();

    rerender(renderSheet(true));
    expect(screen.getByRole('dialog', { name: 'Paid by' })).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
});

test('discard asked from a scrim press (nothing focused): Cancel returns the focus to the sheet', async () => {
    const user = userEvent.setup();
    render(<ControlledSheet dirty onOpenChange={vi.fn()} />);
    const sheet = screen.getByRole('dialog', { name: 'Paid by' });
    const scrim = sheet.previousElementSibling;
    if (!scrim) {
        throw new Error('The sheet has no scrim');
    }

    await nextTick();
    // A press on the scrim leaves nothing focused in a browser.
    if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
    }
    fireEvent.pointerDown(scrim);
    expect(screen.getByRole('alertdialog', { name: 'Discard changes?' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(sheet));
});
