// #1015: TopBar (large, compact, on-cover): the title is a heading, back is a labelled link to the
// parent that prefers the history, icon actions, collapse on scroll.
import { createRef, useRef } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
    createBrowserRouter,
    MemoryRouter,
    Route,
    RouterProvider,
    Routes,
    useLocation,
} from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { TopBar } from './TopBar';
import { useTitleFocusLatch } from './useFocusTitleOnOpen';
import { useIsScrolledPast } from './useIsScrolledPast';

import 'i18n/index';

type ObserverCallback = (entries: Array<Partial<IntersectionObserverEntry>>) => void;

const observers: ObserverCallback[] = [];
const rootMargins: string[] = [];

beforeEach(() => {
    // jsdom keeps one history across tests: start every test on a first entry.
    window.history.replaceState(null, '', '/');
    observers.length = 0;
    rootMargins.length = 0;
    vi.stubGlobal(
        'IntersectionObserver',
        class {
            constructor(callback: ObserverCallback, options?: IntersectionObserverInit) {
                observers.push(callback);
                rootMargins.push(options?.rootMargin ?? '');
            }

            observe() {}

            disconnect() {}
        },
    );
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

const scrollPast = (isPast: boolean) => {
    act(() => {
        observers.forEach(callback =>
            callback([
                {
                    isIntersecting: !isPast,
                    boundingClientRect: { top: isPast ? -10 : 200 } as DOMRect,
                },
            ]),
        );
    });
};

const ADD = 'Add';
const GROUP = 'Lisbon trip';

const LocationPath = () => <output aria-label="Current route">{useLocation().pathname}</output>;

test('compact: the title is a level-1 heading, back is a link named Back with no text', () => {
    render(
        <MemoryRouter>
            <TopBar title="Expense history" backTo="/activity" />
        </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Expense history' })).toBeTruthy();

    const back = screen.getByRole('link', { name: 'Back' });

    expect(back.getAttribute('href')).toBe('/activity');
    expect(back.textContent).toBe('');
    expect(back.querySelector('svg.lucide-chevron-left')).toBeTruthy();
});

test('compact: focusTitleOnOpen focuses the title heading on open, not a field', () => {
    render(
        <MemoryRouter>
            <TopBar title="Group updated" backTo="/activity" focusTitleOnOpen />
        </MemoryRouter>,
    );

    const heading = screen.getByRole('heading', { level: 1, name: 'Group updated' });

    expect(heading.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(heading);
});

test('compact: without focusTitleOnOpen the title is not focusable', () => {
    render(
        <MemoryRouter>
            <TopBar title="Expense history" backTo="/activity" />
        </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { level: 1 }).hasAttribute('tabindex')).toBe(false);
});

test('large: focusTitleOnOpen focuses the large title heading on open (DSH-029)', () => {
    render(
        <MemoryRouter>
            <TopBar variant="large" title="Home" focusTitleOnOpen />
        </MemoryRouter>,
    );

    const heading = screen.getByRole('heading', { level: 1, name: 'Home' });

    expect(heading.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(heading);
});

const OUTSIDE = 'Outside';

// A page that swaps its tree at `lg` (Home): the TopBar of each layout, one latch for both.
const LatchedHome = ({ isDesktop }: { isDesktop: boolean }) => {
    const latch = useTitleFocusLatch();

    return (
        <MemoryRouter>
            <button type="button">{OUTSIDE}</button>
            {isDesktop ? (
                <div>
                    <TopBar variant="large" title="Home" focusTitleOnOpen titleFocusLatch={latch} />
                </div>
            ) : (
                <TopBar variant="large" title="Home" titleFocusLatch={latch} />
            )}
        </MemoryRouter>
    );
};

test('large: DSH-029 opened below lg, widening across lg does not take the focus', () => {
    const view = render(<LatchedHome isDesktop={false} />);
    const outside = screen.getByRole('button', { name: OUTSIDE });

    outside.focus();
    view.rerender(<LatchedHome isDesktop />);

    expect(screen.getByRole('heading', { level: 1, name: 'Home' }).getAttribute('tabindex')).toBe(
        '-1',
    );
    expect(document.activeElement).toBe(outside);
});

test('large: DSH-029 opened from lg, the title is focused once, not again after crossing lg twice', () => {
    const view = render(<LatchedHome isDesktop />);

    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Home' }));

    const outside = screen.getByRole('button', { name: OUTSIDE });

    outside.focus();
    view.rerender(<LatchedHome isDesktop={false} />);
    view.rerender(<LatchedHome isDesktop />);

    expect(document.activeElement).toBe(outside);
});

// The real browser history: React Router keeps the entry index (`idx`) in `history.state`.
const renderInBrowserRouter = () => {
    window.history.replaceState(null, '', '/start');
    const router = createBrowserRouter([
        { path: '/start', element: <LocationPath /> },
        { path: '/parent', element: <LocationPath /> },
        {
            path: '/page',
            element: (
                <>
                    <TopBar title="Expense history" backTo="/parent" />
                    <LocationPath />
                </>
            ),
        },
    ]);

    render(<RouterProvider router={router} />);

    return router;
};

test('back goes back in history when the app has an entry before', async () => {
    const user = userEvent.setup();
    const router = renderInBrowserRouter();

    await act(() => router.navigate('/page'));
    await user.click(screen.getByRole('link', { name: 'Back' }));

    // The history entry, not the parent link: the browser and Android back stay in step.
    await waitFor(() => {
        expect(screen.getByLabelText('Current route').textContent).toBe('/start');
    });
    router.dispose();
});

test('back opens the parent page after a replace from the first entry (join, OAuth callback)', async () => {
    const user = userEvent.setup();
    const router = renderInBrowserRouter();

    await act(() => router.navigate('/page', { replace: true }));
    await user.click(screen.getByRole('link', { name: 'Back' }));

    // History back would leave the app: the link opens the parent instead.
    expect(screen.getByLabelText('Current route').textContent).toBe('/parent');
    router.dispose();
});

test('back opens the parent page when the app was opened on this page', async () => {
    const user = userEvent.setup();

    render(
        <MemoryRouter initialEntries={['/activity/a-1']}>
            <Routes>
                <Route
                    path="/activity/:id"
                    element={<TopBar title="Expense history" backTo="/activity" />}
                />
                <Route path="*" element={null} />
            </Routes>
            <LocationPath />
        </MemoryRouter>,
    );

    await user.click(screen.getByRole('link', { name: 'Back' }));

    expect(screen.getByLabelText('Current route').textContent).toBe('/activity');
});

test('large: one heading below the bar; on scroll the bar shows the title, hidden from AT', () => {
    const { container } = render(
        <MemoryRouter>
            <TopBar
                variant="large"
                title="Friends"
                actions={<button type="button">{ADD}</button>}
            />
        </MemoryRouter>,
    );

    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Friends' })).toBeTruthy();
    expect(screen.getAllByText('Friends')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Add' })).toBeTruthy();

    const bar = container.querySelector('[data-variant="large"]');

    expect(bar?.getAttribute('data-collapsed')).toBe('false');

    scrollPast(true);

    expect(bar?.getAttribute('data-collapsed')).toBe('true');
    expect(screen.getAllByText('Friends')).toHaveLength(2);
    // Still one heading: the bar copy is aria-hidden.
    expect(screen.getAllByRole('heading')).toHaveLength(1);

    scrollPast(false);

    expect(bar?.getAttribute('data-collapsed')).toBe('false');
});

test('on-cover: on-media back over the cover; collapses once the cover scrolled away', () => {
    const coverRef = createRef<HTMLDivElement>();

    const { container } = render(
        <MemoryRouter>
            <TopBar
                variant="on-cover"
                title="Lisbon trip"
                backTo="/dashboard"
                collapseTargetRef={coverRef}
            />
            <div ref={coverRef}>
                <h1>{GROUP}</h1>
            </div>
        </MemoryRouter>,
    );

    const bar = container.querySelector('[data-variant="on-cover"]');
    const back = screen.getByRole('link', { name: 'Back' });

    expect(back.getAttribute('data-variant')).toBe('on-media');
    expect(bar?.getAttribute('data-collapsed')).toBe('false');
    // The cover holds the page heading; the bar adds none.
    expect(screen.getAllByRole('heading')).toHaveLength(1);

    scrollPast(true);

    expect(bar?.getAttribute('data-collapsed')).toBe('true');
    expect(screen.getAllByText('Lisbon trip')).toHaveLength(2);
    expect(screen.getAllByRole('heading')).toHaveLength(1);
});

test('without IntersectionObserver the bar stays expanded', () => {
    vi.unstubAllGlobals();
    vi.stubGlobal('IntersectionObserver', undefined);

    const { container } = render(
        <MemoryRouter>
            <TopBar variant="large" title="Home" />
        </MemoryRouter>,
    );

    expect(container.querySelector('[data-variant="large"]')?.getAttribute('data-collapsed')).toBe(
        'false',
    );
});

test('the collapse line is the measured bar height (safe area, cover +2), not a constant 56', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
        DOMRect.fromRect({ x: 0, y: 0, width: 390, height: 105 }),
    );

    render(
        <MemoryRouter>
            <TopBar variant="large" title="Home" />
        </MemoryRouter>,
    );

    expect(rootMargins).toEqual(['-105px 0px 0px 0px']);
    vi.restoreAllMocks();
});

test('GRP-018 on-cover marks the cover tone (photo by default, plain over the default cover); other variants none', () => {
    const { container, rerender } = render(
        <MemoryRouter>
            <TopBar variant="on-cover" title={GROUP} backTo="/dashboard" />
        </MemoryRouter>,
    );

    const bar = () => container.querySelector<HTMLElement>('[data-variant]');

    expect(bar()?.dataset.coverTone).toBe('photo');

    rerender(
        <MemoryRouter>
            <TopBar variant="on-cover" title={GROUP} backTo="/dashboard" coverTone="plain" />
        </MemoryRouter>,
    );
    expect(bar()?.dataset.coverTone).toBe('plain');

    rerender(
        <MemoryRouter>
            <TopBar variant="compact" title={GROUP} />
        </MemoryRouter>,
    );
    expect(bar()?.dataset.coverTone).toBeUndefined();
});

test('GRP-018 a hidden collapse target (an empty box, display: none) never counts as scrolled past', () => {
    const target = createRef<HTMLDivElement>();

    const { container } = render(
        <MemoryRouter>
            <TopBar
                variant="on-cover"
                title={GROUP}
                backTo="/dashboard"
                collapseTargetRef={target}
            />
            <div ref={target} />
        </MemoryRouter>,
    );

    act(() => {
        observers.forEach(callback =>
            callback([
                {
                    isIntersecting: false,
                    boundingClientRect: DOMRect.fromRect({ x: 0, y: 0, width: 0, height: 0 }),
                },
            ]),
        );
    });

    expect(
        container.querySelector('[data-variant="on-cover"]')?.getAttribute('data-collapsed'),
    ).toBe('false');
});

// A bar that mounts later (GroupDesktopHeader from `sm`), measured again through `remeasureKey`.
const LateBar = ({ isBarMounted }: { isBarMounted: boolean }) => {
    const target = useRef<HTMLDivElement>(null);
    const bar = useRef<HTMLDivElement>(null);

    useIsScrolledPast(target, bar, isBarMounted);

    return (
        <>
            {isBarMounted ? <div ref={bar} /> : null}
            <div ref={target} />
        </>
    );
};

test('GRP-018 a bar that mounts later is measured again through remeasureKey', () => {
    const { rerender } = render(<LateBar isBarMounted={false} />);

    expect(rootMargins).toEqual(['-56px 0px 0px 0px']);

    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
        DOMRect.fromRect({ x: 0, y: 0, width: 768, height: 103 }),
    );
    rerender(<LateBar isBarMounted />);

    expect(rootMargins[rootMargins.length - 1]).toBe('-103px 0px 0px 0px');
});
