import { useState } from 'react';
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { ConfirmSheet } from './ConfirmSheet';
import { Dialog } from './Dialog';
import { Menu } from './Menu';
import { OVERLAY_HISTORY_MARKER } from './overlayHistory';
import { pressBack, settleHistory } from './overlayTestUtils';
import { Sheet } from './Sheet';

const PAGE_PATH = '/groups/1?tab=balances';
const pageUrl = (): string => new URL(PAGE_PATH, window.location.origin).href;

const markerNow = (): unknown =>
    (window.history.state as Record<string, unknown> | null)?.[OVERLAY_HISTORY_MARKER];

const OPEN_SHEET = 'Open sheet';
const ROWS = 'Rows';
const MORE = '...';
const LEAVE = 'Leave';
const ROW = 'Row';
const NEXT_PAGE = 'Next page';

// A stand-in for react-router's popstate listener (bubble phase): what reaches it is a page change.
const routerPops = vi.fn();

beforeEach(async () => {
    // Every test starts on a page entry of its own, as after a router navigation.
    await settleHistory();
    window.history.pushState({ idx: 3, key: 'page' }, '', PAGE_PATH);
    window.addEventListener('popstate', routerPops);
    routerPops.mockClear();
});

afterEach(() => {
    window.removeEventListener('popstate', routerPops);
});

const ControlledSheet = ({
    dirty = false,
    busy = false,
    initialOpen = true,
}: {
    dirty?: boolean;
    busy?: boolean;
    initialOpen?: boolean;
}) => {
    const [isOpen, setIsOpen] = useState(initialOpen);

    return (
        <>
            <button type="button" onClick={() => setIsOpen(true)}>
                {OPEN_SHEET}
            </button>
            <Sheet title="Paid by" open={isOpen} dirty={dirty} busy={busy} onOpenChange={setIsOpen}>
                <p>{ROWS}</p>
            </Sheet>
        </>
    );
};

test('OVL-001 opening pushes one entry with the same URL; Back closes only the overlay', async () => {
    const lengthBefore = window.history.length;
    render(<ControlledSheet />);
    await settleHistory();

    expect(window.history.length).toBe(lengthBefore + 1);
    expect(markerNow()).toEqual(expect.any(String));
    // The router's state is kept (same idx and key: the same location for react-router).
    expect(window.history.state).toMatchObject({ idx: 3, key: 'page' });
    expect(window.location.href).toBe(pageUrl());

    await pressBack();

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.location.href).toBe(pageUrl());
    expect(window.history.state).toEqual({ idx: 3, key: 'page' });
    // The page never saw the overlay's popstates.
    expect(routerPops).not.toHaveBeenCalled();
});

test('OVL-004 closing with the close control removes the entry: state and URL as before', async () => {
    const user = userEvent.setup();
    render(<ControlledSheet />);
    await settleHistory();

    await user.click(screen.getByRole('button', { name: 'Close' }));
    await settleHistory();

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.history.state).toEqual({ idx: 3, key: 'page' });
    expect(window.location.href).toBe(pageUrl());
    expect(routerPops).not.toHaveBeenCalled();

    // Opening again reuses the place: one entry, not a growing stack of dead ones.
    const lengthAfterClose = window.history.length;
    await user.click(screen.getByRole('button', { name: OPEN_SHEET }));
    await settleHistory();
    expect(window.history.length).toBe(lengthAfterClose);
    await pressBack();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.history.state).toEqual({ idx: 3, key: 'page' });
});

test('OVL-004 Escape closes without leaving a Back step', async () => {
    const user = userEvent.setup();
    render(<ControlledSheet />);
    await settleHistory();

    await user.keyboard('{Escape}');
    await settleHistory();

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(markerNow()).toBeUndefined();
});

test('OVL-003 Back on a dirty sheet asks to discard; Back again is Cancel; then Discard closes', async () => {
    const user = userEvent.setup();
    render(<ControlledSheet dirty />);
    await settleHistory();

    await pressBack();

    // Stacked: the discard confirm over the sheet (which the confirm hides from assistive tech).
    expect(screen.getByRole('alertdialog', { name: 'Discard changes?' })).toBeTruthy();
    expect(screen.getByText(ROWS)).toBeTruthy();

    await pressBack();

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Paid by' })).toBeTruthy();
    expect(markerNow()).toEqual(expect.any(String));

    await pressBack();
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    await settleHistory();

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(window.history.state).toEqual({ idx: 3, key: 'page' });
    expect(routerPops).not.toHaveBeenCalled();
});

test('OVL-003 Back does not close a busy sheet, and its entry stays for the next Back', async () => {
    render(<ControlledSheet busy />);
    await settleHistory();

    await pressBack();

    expect(screen.getByRole('dialog', { name: 'Paid by' })).toBeTruthy();
    expect(markerNow()).toEqual(expect.any(String));
    expect(window.location.href).toBe(pageUrl());
    expect(routerPops).not.toHaveBeenCalled();
});

test('OVL-003 Back does not cancel a pending confirm', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
        <ConfirmSheet
            open
            onOpenChange={onOpenChange}
            title="Delete Lisbon trip?"
            description="All expenses are removed."
            actionLabel="Delete group"
            onAction={() => new Promise<void>(() => undefined)}
        />,
    );
    await settleHistory();
    await user.click(screen.getByRole('button', { name: 'Delete group' }));

    await pressBack();

    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalled();
});

test('OVL-001 a Menu over a Dialog: Back closes the menu first, then the dialog', async () => {
    const user = userEvent.setup();
    const Harness = () => {
        const [isOpen, setIsOpen] = useState(true);
        return (
            <Dialog title="Edit group" open={isOpen} onOpenChange={setIsOpen}>
                <Menu
                    title="Lisbon trip"
                    items={[{ value: 'edit', label: 'Edit group', onSelect: () => undefined }]}
                    trigger={
                        <button type="button" aria-label="Group actions">
                            {MORE}
                        </button>
                    }
                />
            </Dialog>
        );
    };
    render(<Harness />);
    await settleHistory();
    await user.click(screen.getByRole('button', { name: 'Group actions' }));
    await settleHistory();
    expect(screen.getByRole('menu')).toBeTruthy();

    await pressBack();

    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Edit group' })).toBeTruthy();

    await pressBack();

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.history.state).toEqual({ idx: 3, key: 'page' });
    expect(routerPops).not.toHaveBeenCalled();
});

test('OVL-004 leaving the page with an overlay open: one Back from the next page reaches this one', async () => {
    const Harness = () => {
        const [isOnPage, setIsOnPage] = useState(true);
        return isOnPage ? (
            <>
                <button
                    type="button"
                    onClick={() => {
                        // A router navigation, then the page (and its sheet) unmounts.
                        window.history.pushState({ idx: 4, key: 'next' }, '', '/groups/2');
                        setIsOnPage(false);
                    }}
                >
                    {LEAVE}
                </button>
                <Sheet title="Paid by" open onOpenChange={() => undefined}>
                    <button type="button" onClick={() => undefined}>
                        {ROW}
                    </button>
                </Sheet>
            </>
        ) : (
            <p>{NEXT_PAGE}</p>
        );
    };
    render(<Harness />);
    await settleHistory();
    // The leave control is under the modal sheet: press it programmatically.
    const leave = screen.getByRole('button', { name: LEAVE, hidden: true });
    act(() => leave.click());
    await settleHistory();

    expect(window.location.pathname).toBe('/groups/2');

    await pressBack();

    // The overlay's orphan entry is skipped: one Back lands on the page entry itself.
    expect(window.location.href).toBe(pageUrl());
    expect(window.history.state).toEqual({ idx: 3, key: 'page' });
    // The router saw the page change (once), not the skip.
    expect(routerPops).toHaveBeenCalledTimes(1);
});

test('OVL-004 a replace navigation from an open confirm replaces the page: Back goes to the page before it', async () => {
    // The page before the group page, then the group page itself.
    window.history.pushState({ idx: 2, key: 'groups' }, '', '/groups');
    window.history.pushState({ idx: 3, key: 'page' }, '', PAGE_PATH);
    render(
        <ConfirmSheet
            open
            onOpenChange={() => undefined}
            title="Delete Lisbon trip?"
            description="All expenses are removed."
            actionLabel="Delete group"
            onAction={() => {
                // As `navigate(ROUTES.DASHBOARD, { replace: true })` after the delete.
                window.history.replaceState({ idx: 3, key: 'dashboard' }, '', '/dashboard');
            }}
            pending={false}
        />,
    );
    await settleHistory();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Delete group' }));
    expect(window.location.pathname).toBe('/dashboard');

    // The router unmounts the group page and its confirm.
    cleanup();
    await settleHistory();

    // The dashboard took the group page's entry, with the router's exact state.
    expect(window.location.pathname).toBe('/dashboard');
    expect(window.history.state).toEqual({ idx: 3, key: 'dashboard' });
    expect(routerPops).not.toHaveBeenCalled();

    await pressBack();

    expect(window.location.pathname).toBe('/groups');
    expect(window.history.state).toEqual({ idx: 2, key: 'groups' });
});

test('OVL-004 a replace navigation while the close is going Back lands on the page entry', async () => {
    window.history.pushState({ idx: 2, key: 'groups' }, '', '/groups');
    window.history.pushState({ idx: 3, key: 'page' }, '', PAGE_PATH);
    render(<ControlledSheet />);
    await settleHistory();

    const close = screen.getByRole('button', { name: 'Close' });
    await act(async () => {
        close.click();
        await Promise.resolve();
    });
    // The close's Back is in flight: the overlay's entry is still current.
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(markerNow()).toEqual(expect.any(String));
    // The router replaces the entry being left; the replace moves to the entry the Back lands on.
    window.history.replaceState({ idx: 3, key: 'dashboard' }, '', '/dashboard');
    await settleHistory();

    expect(window.location.pathname).toBe('/dashboard');
    expect(window.history.state).toEqual({ idx: 3, key: 'dashboard' });
    expect(routerPops).not.toHaveBeenCalled();

    await pressBack();
    expect(window.location.pathname).toBe('/groups');
});

test('OVL-004 Forward onto a closed overlay entry of the same page is skipped without a page change', async () => {
    const user = userEvent.setup();
    render(<ControlledSheet />);
    await settleHistory();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await settleHistory();

    window.history.forward();
    await settleHistory();

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.history.state).toEqual({ idx: 3, key: 'page' });
    expect(window.location.href).toBe(pageUrl());
    expect(routerPops).not.toHaveBeenCalled();
});

/** Closes the sheet with its close control; the close's Back is then in flight. */
const closeAndLeaveBackInFlight = async () => {
    const close = screen.getByRole('button', { name: 'Close' });
    await act(async () => {
        close.click();
        await Promise.resolve();
    });
    expect(markerNow()).toEqual(expect.any(String));
};

test('OVL-004 a popstate long after our Back started is not taken as ours', async () => {
    render(<ControlledSheet />);
    await settleHistory();
    await closeAndLeaveBackInFlight();
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 11_000);

    await settleHistory();
    clock.mockRestore();

    // Not swallowed: past the limit the popstate is the page's.
    expect(routerPops).toHaveBeenCalledOnce();
});

test('OVL-004 a bfcache restore drops the Back in flight', async () => {
    render(<ControlledSheet />);
    await settleHistory();
    await closeAndLeaveBackInFlight();

    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    await settleHistory();

    expect(routerPops).toHaveBeenCalledOnce();
});

test('OVL-004 a second copy of the module (hot reload) keeps a history wrapper added on top of ours', async () => {
    const first = await import('./overlayHistory');
    const firstHook = renderHook(() => first.useBackDismiss(true, () => undefined));
    await settleHistory();

    // Another library (Sentry) wraps pushState on top of ours.
    const underneath = window.history.pushState;
    const seen = vi.fn();
    const outerWrapper: History['pushState'] = (state, unused, url) => {
        seen();
        underneath.call(window.history, state, unused, url);
    };
    window.history.pushState = outerWrapper;

    vi.resetModules();
    const second = await import('./overlayHistory');
    firstHook.unmount();
    await settleHistory();
    const secondHook = renderHook(() => second.useBackDismiss(true, () => undefined));
    await settleHistory();

    // The second copy wraps on top; the outer wrapper is still in the chain.
    const lengthBefore = window.history.length;
    window.history.pushState({ idx: 4, key: 'next' }, '', PAGE_PATH);
    expect(seen).toHaveBeenCalled();
    expect(window.history.length).toBe(lengthBefore + 1);

    secondHook.unmount();
    await settleHistory();
    Reflect.deleteProperty(window.history, 'pushState');
});
