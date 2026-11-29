import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';

import { APP_VERSION } from 'constants/version';

const mocks = vi.hoisted(() => ({
    updateServiceWorker: vi.fn<(reloadPage?: boolean) => Promise<void>>(),
    captureMessage: vi.fn(),
    checkForServiceWorkerUpdate: vi.fn<() => Promise<boolean>>(),
    reloadApp: vi.fn(),
}));

vi.mock('@sentry/react', () =>
    vi.importActual<typeof import('@sentry/react')>('@sentry/react').then(actual => ({
        ...actual,
        captureMessage: mocks.captureMessage,
    })),
);

vi.mock('i18n', () => ({
    i18n: {
        t: (key: string) => key,
    },
}));

vi.mock('helpers/appUpdate', () => ({
    updateServiceWorker: mocks.updateServiceWorker,
    checkForServiceWorkerUpdate: mocks.checkForServiceWorkerUpdate,
    reloadApp: mocks.reloadApp,
}));

import { GlobalErrorBoundary } from './index';

const CRASH_MESSAGE = 'provider crashed';

const CrashingChild = () => {
    throw new Error(CRASH_MESSAGE);
};

beforeEach(() => {
    vi.clearAllMocks();
    mocks.updateServiceWorker.mockResolvedValue(undefined);
    mocks.checkForServiceWorkerUpdate.mockResolvedValue(false);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    window.history.replaceState({}, '', '/groups/current');
});

test('#1011 renders the crash ResultScreen with one Reload inside the shared background without providers', () => {
    const { container } = render(
        <GlobalErrorBoundary>
            <CrashingChild />
        </GlobalErrorBoundary>,
    );

    const fallback = screen.getByRole('alert');

    expect(container.firstElementChild?.contains(fallback)).toBe(true);
    expect(container.firstElementChild).not.toBe(fallback);
    expect(fallback.tagName).toBe('MAIN');
    expect(screen.getByRole('heading', { level: 1, name: 'errorBoundary.title' })).toBeTruthy();
    expect(screen.getByText('errorBoundary.description')).toBeTruthy();
    expect(fallback.querySelector('[data-result-tile]')?.getAttribute('data-result-tile')).toBe(
        'danger',
    );
    expect(screen.getAllByRole('button').map(button => button.textContent)).toEqual([
        'errorBoundary.reload',
    ]);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByText(CRASH_MESSAGE)).toBeNull();
    expect(screen.queryByText(APP_VERSION)).toBeNull();
    expect(screen.queryByText('buttons.copyReport')).toBeNull();
});

test('#1011 in dark mode the crash screen sets its own surface and colour scheme wrapper', () => {
    document.documentElement.classList.add('dark');

    try {
        render(
            <GlobalErrorBoundary>
                <CrashingChild />
            </GlobalErrorBoundary>,
        );

        const wrapper = screen.getByRole('alert').closest('[data-global-error]');
        expect(wrapper?.classList.contains('global-error')).toBe(true);
        // `styles.css`: `.global-error` sets the page surface and `color-scheme: light`, and
        // `.dark .global-error` switches it to dark (jsdom applies no stylesheets).
        expect(wrapper?.closest('.dark')).toBe(document.documentElement);
    } finally {
        document.documentElement.classList.remove('dark');
    }
});

test('reloads the current page once when Reload is clicked repeatedly', () => {
    const user = userEvent.setup();

    render(
        <GlobalErrorBoundary>
            <CrashingChild />
        </GlobalErrorBoundary>,
    );

    const reload = screen.getByRole('button', { name: 'errorBoundary.reload' });

    return user
        .click(reload)
        .then(() => user.click(reload))
        .then(() => {
            // M1: the open draft may be what crashed, so it is not saved for after the reload.
            expect(mocks.reloadApp).toHaveBeenCalledExactlyOnceWith({ keepDraft: false });
            expect(mocks.updateServiceWorker).not.toHaveBeenCalled();
            expect(reload.hasAttribute('disabled')).toBe(true);
            expect(mocks.captureMessage).toHaveBeenCalledWith(
                'Application recovery action',
                expect.objectContaining({
                    extra: {
                        action: 'manual-reload',
                        appVersion: APP_VERSION,
                        errorTimestamp: expect.any(String),
                    },
                }),
            );
        });
});

// Spec 04 §2.11 (A-26): with a waiting worker the one Reload applies the update through the single
// path of `ServiceWorkerManager` (`updateServiceWorker(true)`), which reloads once it controls.
test('with an available update Reload applies it through updateServiceWorker(true) without the draft', () => {
    mocks.checkForServiceWorkerUpdate.mockResolvedValue(true);
    mocks.updateServiceWorker.mockReturnValue(new Promise<void>(() => undefined));
    const user = userEvent.setup();

    render(
        <GlobalErrorBoundary>
            <CrashingChild />
        </GlobalErrorBoundary>,
    );

    const reload = screen.getByRole('button', { name: 'errorBoundary.reload' });

    return vi
        .waitFor(() => {
            expect(mocks.checkForServiceWorkerUpdate).toHaveBeenCalledOnce();
        })
        .then(() => user.click(reload))
        .then(() => user.click(reload))
        .then(() => {
            expect(mocks.updateServiceWorker).toHaveBeenCalledExactlyOnceWith(true, {
                keepDraft: false,
            });
            expect(mocks.reloadApp).not.toHaveBeenCalled();
            expect(reload.hasAttribute('disabled')).toBe(true);
            expect(reload.textContent).toContain('errorBoundary.updatingApp');
            expect(mocks.captureMessage).toHaveBeenCalledWith(
                'Application recovery action',
                expect.objectContaining({
                    extra: expect.objectContaining({ action: 'update-applied' }),
                }),
            );
        });
});

test('reloads without an update when the update check fails', () => {
    mocks.checkForServiceWorkerUpdate.mockRejectedValue(new Error('offline'));
    const user = userEvent.setup();

    render(
        <GlobalErrorBoundary>
            <CrashingChild />
        </GlobalErrorBoundary>,
    );

    return vi
        .waitFor(() => {
            expect(mocks.checkForServiceWorkerUpdate).toHaveBeenCalledOnce();
        })
        .then(() => user.click(screen.getByRole('button', { name: 'errorBoundary.reload' })))
        .then(() => {
            expect(mocks.reloadApp).toHaveBeenCalledOnce();
            expect(mocks.updateServiceWorker).not.toHaveBeenCalled();
        });
});

test('reloads even when action diagnostics cannot be reported', () => {
    mocks.captureMessage.mockImplementation(() => {
        throw new Error('telemetry unavailable');
    });
    const user = userEvent.setup();

    render(
        <GlobalErrorBoundary>
            <CrashingChild />
        </GlobalErrorBoundary>,
    );

    return user.click(screen.getByRole('button', { name: 'errorBoundary.reload' })).then(() => {
        expect(mocks.reloadApp).toHaveBeenCalledOnce();
    });
});

test('does not automatically reload when the same crash renders again', () => {
    const firstRender = render(
        <GlobalErrorBoundary>
            <CrashingChild />
        </GlobalErrorBoundary>,
    );

    firstRender.unmount();

    render(
        <GlobalErrorBoundary>
            <CrashingChild />
        </GlobalErrorBoundary>,
    );

    expect(mocks.reloadApp).not.toHaveBeenCalled();
    expect(mocks.updateServiceWorker).not.toHaveBeenCalled();
});
