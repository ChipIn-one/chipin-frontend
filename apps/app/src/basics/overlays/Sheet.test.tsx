import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';

import { OverlayScroll, OverlayTitle } from './OverlayShell';
import { emulatePhone, nextTick, press, resetViewport } from './overlayTestUtils';
import { Sheet } from './Sheet';
import { StickyActionBar } from './StickyActionBar';

const ROWS = 'Rows';
const RECORD = 'Record';
const OPEN = 'Open';
const HERO_TITLE = 'A year of Premium, free';
const HELP = 'Help';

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

// jsdom has no exit animation: this checks the offset is still set when the close starts.
test('a dismissing swipe keeps the drag offset, so the exit starts where the finger let go', () => {
    emulatePhone();
    const onOpenChange = vi.fn();
    render(<ControlledSheet onOpenChange={onOpenChange} />);
    const dialog = screen.getByRole('dialog');

    swipeDown(grabberOf(dialog), 200);

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(dialog.style.getPropertyValue('--_drag-y')).toBe('200px');
    expect(dialog.dataset.dragging).toBe('true');
});

test('a short swipe snaps back to rest', () => {
    emulatePhone();
    render(<ControlledSheet onOpenChange={vi.fn()} />);
    const dialog = screen.getByRole('dialog');

    swipeDown(grabberOf(dialog), 20);

    expect(dialog.style.getPropertyValue('--_drag-y')).toBe('');
    expect(dialog.dataset.dragging).toBeUndefined();
});

test('a dismissing swipe on a dirty sheet snaps it back while the discard question is open', async () => {
    emulatePhone();
    render(<ControlledSheet dirty onOpenChange={vi.fn()} />);
    const dialog = screen.getByRole('dialog');

    swipeDown(grabberOf(dialog), 200);

    expect(screen.getByRole('alertdialog', { name: 'Discard changes?' })).toBeTruthy();
    await waitFor(() => expect(dialog.style.getPropertyValue('--_drag-y')).toBe(''));
    expect(dialog.dataset.dragging).toBeUndefined();
});

test('a sheet reopened after a swipe dismiss starts at rest', async () => {
    emulatePhone();
    const user = userEvent.setup();
    const Reopenable = () => {
        const [isOpen, setIsOpen] = useState(true);
        return (
            <>
                <button type="button" onClick={() => setIsOpen(true)}>
                    {RECORD}
                </button>
                <Sheet title="Paid by" open={isOpen} onOpenChange={setIsOpen}>
                    <p>{ROWS}</p>
                </Sheet>
            </>
        );
    };
    render(<Reopenable />);

    swipeDown(grabberOf(screen.getByRole('dialog')), 200);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(screen.getByRole('button', { name: RECORD }));

    const reopened = screen.getByRole('dialog');
    expect(reopened.style.getPropertyValue('--_drag-y')).toBe('');
    expect(reopened.dataset.dragging).toBeUndefined();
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
    await press(scrim);
    expect(screen.getByRole('alertdialog', { name: 'Discard changes?' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(sheet));
});

// #1123: an overlay never focuses a text field as it opens, so the on-screen keyboard opens only on
// the user's tap; the focus lands on its header control or, while busy disables it, the panel.
test.each([
    ['idle', false, true],
    ['idle on a phone', false, false],
    ['busy', true, true],
])(
    '#1123 a sheet with fields opens (%s) with no text field focused',
    async (_name, busy, isWide) => {
        if (!isWide) {
            emulatePhone();
        }
        const user = userEvent.setup();
        render(
            <Sheet title="Rename" busy={busy} trigger={<button type="button">{OPEN}</button>}>
                <input aria-label="Name" />
                <textarea aria-label="Note" />
            </Sheet>,
        );

        await user.click(screen.getByRole('button', { name: OPEN }));
        const sheet = await screen.findByRole('dialog', { name: 'Rename' });

        await waitFor(() => expect(sheet.contains(document.activeElement)).toBe(true));
        expect(document.activeElement).not.toBeInstanceOf(HTMLInputElement);
        expect(document.activeElement).not.toBeInstanceOf(HTMLTextAreaElement);
        if (busy) {
            expect(document.activeElement).toBe(sheet);
        }

        // The user's tap focuses the field.
        await user.click(screen.getByRole('textbox', { name: 'Name' }));
        expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Name' }));
    },
);

test('titleInBody: the body heading names the sheet and the header shows only close', () => {
    render(
        <Sheet open titleInBody onOpenChange={() => undefined}>
            <OverlayTitle>{HERO_TITLE}</OverlayTitle>
            <p>{ROWS}</p>
        </Sheet>,
    );

    expect(screen.getByRole('dialog', { name: HERO_TITLE })).toBeTruthy();
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
});

test('USR-119 USR-118 a subtitle is one visible helper line that describes the sheet; the header action sits before the title, close stays', () => {
    render(
        <Sheet
            title="Paid by"
            subtitle="Who paid the bill?"
            headerAction={<button type="button">{HELP}</button>}
            open
        >
            <p>{ROWS}</p>
        </Sheet>,
    );

    const dialog = screen.getByRole('dialog', { name: 'Paid by' });
    const helper = screen.getByText('Who paid the bill?');

    expect(dialog.getAttribute('aria-describedby')).toBe(helper.id);
    const help = screen.getByRole('button', { name: HELP });
    const title = screen.getByRole('heading', { name: 'Paid by' });
    expect(help.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
});

test('USR-119 with a description, the subtitle is shown but the description stays the accessible one', () => {
    render(
        <Sheet title="Split" subtitle="Who shares it, and how." description="Hidden" open>
            <p>{ROWS}</p>
        </Sheet>,
    );

    const dialog = screen.getByRole('dialog', { name: 'Split' });

    expect(screen.getByText('Who shares it, and how.')).toBeTruthy();
    expect(dialog.getAttribute('aria-describedby')).toBe(screen.getByText('Hidden').id);
});

const NESTED_BODY = 'Nested body';

test('USR-118 a press or drag inside a sheet opened from the header action does not swipe the sheet below', () => {
    emulatePhone();
    const onOpenChange = vi.fn();
    render(
        <Sheet
            title="Paid by"
            open
            onOpenChange={onOpenChange}
            headerAction={
                <Sheet title="Paid by and Split" open>
                    <p>{NESTED_BODY}</p>
                </Sheet>
            }
        >
            <p>{ROWS}</p>
        </Sheet>,
    );

    // The nested sheet hides the one below from assistive tech: the lower panel is the first.
    const [lower] = screen.getAllByRole('dialog', { hidden: true });
    if (!lower) {
        throw new Error('No sheet');
    }
    expect(lower.textContent).toContain(ROWS);
    const nestedText = screen.getByText(NESTED_BODY);

    fireEvent.pointerDown(nestedText, { button: 0, pointerId: 1, clientY: 100 });
    expect(lower.dataset.dragging).toBeUndefined();

    swipeDown(nestedText, 300);
    expect(lower.dataset.dragging).toBeUndefined();
    expect(lower.style.getPropertyValue('--_drag-y')).toBe('');
    expect(onOpenChange).not.toHaveBeenCalled();
});
