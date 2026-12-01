// #1015: TopBar (large, compact, on-cover): the title is a heading, back is a labelled link to the
// parent that prefers the history, icon actions, collapse on scroll.
import { createRef } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { TopBar } from './TopBar';

import 'i18n/index';

type ObserverCallback = (entries: Array<Partial<IntersectionObserverEntry>>) => void;

const observers: ObserverCallback[] = [];

beforeEach(() => {
    observers.length = 0;
    vi.stubGlobal(
        'IntersectionObserver',
        class {
            constructor(callback: ObserverCallback) {
                observers.push(callback);
            }

            observe() {}

            disconnect() {}
        },
    );
});

afterEach(() => {
    vi.unstubAllGlobals();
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

test('back goes back in history when the app has an entry before', async () => {
    const user = userEvent.setup();

    render(
        <MemoryRouter initialEntries={['/activity', '/activity/a-1']} initialIndex={1}>
            <Routes>
                <Route
                    path="/activity/:id"
                    element={<TopBar title="Expense history" backTo="/somewhere-else" />}
                />
                <Route path="*" element={null} />
            </Routes>
            <LocationPath />
        </MemoryRouter>,
    );

    await user.click(screen.getByRole('link', { name: 'Back' }));

    // The history entry, not the fallback link: the browser and Android back stay in step.
    expect(screen.getByLabelText('Current route').textContent).toBe('/activity');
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
