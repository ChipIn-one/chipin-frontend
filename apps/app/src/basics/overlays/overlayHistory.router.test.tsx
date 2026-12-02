import { useState } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
    createBrowserRouter,
    Outlet,
    RouterProvider,
    type RouterState,
    useNavigate,
} from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { ConfirmSheet } from './ConfirmSheet';
import { installOverlayHistory, OVERLAY_HISTORY_MARKER } from './overlayHistory';
import { pressBack, settleHistory } from './overlayTestUtils';

// #1175 in jsdom with react-router itself: the overlay entries against a real browser router that
// registers its popstate listener after the overlay history's, as `createAppRouter` does.

const START_PAGE = 'Start page';
const GROUP_PAGE = 'Lisbon trip';
const DASHBOARD = 'Dashboard';
const REMOVE_GROUP = 'Remove group';
const DELETE = 'Delete';
const LOADING = 'Loading';
const GROUP_PATH = '/group/1';

/** What the window helper keeps for a hot reload: it uninstalls the helper (a fresh one per test). */
const UNINSTALL_KEY = Symbol.for('chipin.overlayHistory.uninstall');

const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

/** Lets the loaders (a few ms) and the history traversals they chain land. */
const settle = async (): Promise<void> => {
    for (let round = 0; round < 3; round += 1) {
        await act(() => sleep(40));
        await settleHistory();
    }
};

const markerNow = (): unknown =>
    (window.history.state as Record<string, unknown> | null)?.[OVERLAY_HISTORY_MARKER];

const loads = { session: 0, dashboard: 0 };
const timing = { dashboardLoaderMs: 0 };
let router: ReturnType<typeof createBrowserRouter> | null = null;

/**
 * Chromium runs the listeners at `window` (the popstate target) in registration order, ignoring
 * `capture`; jsdom (like Firefox and WebKit) runs capture listeners first. Without `capture`, jsdom
 * runs them in registration order too.
 */
const emulateChromiumPopstateOrder = (): void => {
    const add = window.addEventListener.bind(window);
    const remove = window.removeEventListener.bind(window);
    const withoutCapture = (
        type: string,
        options: boolean | AddEventListenerOptions | undefined,
    ): boolean | AddEventListenerOptions | undefined => {
        if (type !== 'popstate') {
            return options;
        }
        return typeof options === 'object' ? { ...options, capture: false } : false;
    };
    vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) =>
        add(type, listener, withoutCapture(type, options)),
    );
    vi.spyOn(window, 'removeEventListener').mockImplementation((type, listener, options) =>
        remove(type, listener, withoutCapture(type, options)),
    );
};

const GroupPage = () => {
    const navigate = useNavigate();
    const [isOpen, setIsOpen] = useState(false);

    return (
        <>
            <h1>{GROUP_PAGE}</h1>
            <button type="button" onClick={() => setIsOpen(true)}>
                {REMOVE_GROUP}
            </button>
            <ConfirmSheet
                open={isOpen}
                onOpenChange={setIsOpen}
                title="Delete Lisbon trip?"
                description="All expenses are removed."
                actionLabel={DELETE}
                // The shape of `RemoveGroupAlertDialog`: the request, then a replace to the dashboard.
                onAction={() =>
                    sleep(5).then(() => {
                        void navigate('/dashboard', { replace: true });
                    })
                }
            />
        </>
    );
};

/** As `createAppRouter`: the overlay history first, then the browser router. */
const renderApp = async (): Promise<ReturnType<typeof createBrowserRouter>> => {
    installOverlayHistory();
    const created = createBrowserRouter([
        {
            path: '/',
            element: <Outlet />,
            hydrateFallbackElement: <p>{LOADING}</p>,
            children: [
                {
                    // As `AuthLayout` with `requireSession`: a pathless parent with an async loader.
                    id: 'auth',
                    element: <Outlet />,
                    loader: async () => {
                        loads.session += 1;
                        await sleep(5);
                        return null;
                    },
                    children: [
                        { path: 'start', element: <p>{START_PAGE}</p> },
                        { path: 'group/:groupId', element: <GroupPage /> },
                        {
                            path: 'dashboard',
                            loader: async () => {
                                loads.dashboard += 1;
                                await sleep(timing.dashboardLoaderMs);
                                return null;
                            },
                            element: <p>{DASHBOARD}</p>,
                        },
                    ],
                },
            ],
        },
    ]);
    router = created;
    render(<RouterProvider router={created} />);
    expect(await screen.findByText(START_PAGE)).toBeTruthy();
    await act(() => created.navigate(GROUP_PATH));
    expect(await screen.findByText(GROUP_PAGE)).toBeTruthy();
    return created;
};

beforeEach(async () => {
    await settleHistory();
    // The page before the group page.
    window.history.pushState(null, '', '/start');
    loads.session = 0;
    loads.dashboard = 0;
    timing.dashboardLoaderMs = 0;
    emulateChromiumPopstateOrder();
});

afterEach(async () => {
    cleanup();
    await settleHistory();
    router?.dispose();
    router = null;
    const uninstall: unknown = Reflect.get(window, UNINSTALL_KEY);
    if (typeof uninstall === 'function') {
        Reflect.apply(uninstall, undefined, []);
    }
    vi.restoreAllMocks();
});

const deleteFromConfirm = async (): Promise<void> => {
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: REMOVE_GROUP }));
    await settleHistory();
    expect(markerNow()).toEqual(expect.any(String));
    await user.click(screen.getByRole('button', { name: DELETE }));
    await settle();
};

const expectDashboardThenBackToStart = async (
    app: ReturnType<typeof createBrowserRouter>,
): Promise<void> => {
    expect(window.location.pathname).toBe('/dashboard');
    expect(app.state.location.pathname).toBe('/dashboard');
    expect(screen.getByText(DASHBOARD)).toBeTruthy();
    expect(screen.queryByText(GROUP_PAGE)).toBeNull();
    expect(markerNow()).toBeUndefined();

    window.history.back();
    await settle();

    // The dashboard replaced the group page: Back goes to the page before it.
    expect(window.location.pathname).toBe('/start');
    expect(app.state.location.pathname).toBe('/start');
    expect(screen.getByText(START_PAGE)).toBeTruthy();
};

test('OVL-004 Delete in a confirm, the replace landing before the close: the dashboard stays; Back skips the group (Chromium listener order)', async () => {
    const app = await renderApp();

    await deleteFromConfirm();

    await expectDashboardThenBackToStart(app);
});

test('OVL-004 Delete in a confirm, the close starting before the router replaces (slow loader): the dashboard stays; Back skips the group (Chromium listener order)', async () => {
    // The dashboard loads after the confirm's close has gone Back.
    timing.dashboardLoaderMs = 25;
    const app = await renderApp();

    await deleteFromConfirm();

    expect(loads.dashboard).toBe(1);
    await expectDashboardThenBackToStart(app);
});

test('OVL-001 Back on an open confirm closes it without reaching the router (Chromium listener order)', async () => {
    const app = await renderApp();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: REMOVE_GROUP }));
    await settleHistory();
    const { key } = app.state.location;
    const sessionLoads = loads.session;
    const updates: RouterState[] = [];
    const unsubscribe = app.subscribe(state => updates.push(state));

    await pressBack();
    await settle();
    unsubscribe();

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(window.location.pathname).toBe(GROUP_PATH);
    expect(markerNow()).toBeUndefined();
    // The router saw no navigation: same location, no loader run, no state change.
    expect(app.state.location.pathname).toBe(GROUP_PATH);
    expect(app.state.location.key).toBe(key);
    expect(loads.session).toBe(sessionLoads);
    expect(updates).toEqual([]);
});
