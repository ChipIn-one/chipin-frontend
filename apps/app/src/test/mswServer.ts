import { http, HttpResponse, type RequestHandler } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll } from 'vitest';

/**
 * Minimal valid answers to the GETs a signed-in screen sends on its own (the self user, the groups
 * and friends lists, rates, dashboard balances, the user's own activity previews), so a test that
 * does not care about them gets no unhandled-request noise. The self user's id matches no test
 * user, so its response never writes a test's `LocalUser`. A test's `server.use(...)` handler is
 * matched first and wins.
 */
export const defaultMswHandlers: readonly RequestHandler[] = [
    http.get('*/users/self', () =>
        HttpResponse.json({
            id: 'msw-default-self-user',
            email: 'msw-default@example.com',
            displayName: 'Default User',
            picture: null,
            role: 'USER',
            isPremium: false,
            subscriptionUntil: null,
            inviteToken: 'msw-default-invite-token',
            lastSelectedCurrency: null,
            settings: {
                defaultCurrency: 'USD',
                defaultCategory: 'food',
                timeFormat: '24h',
                language: 'en',
                theme: 'system',
                simplifyDebts: true,
                skipCategory: false,
                soloModeByDefault: false,
                saveGroupExpensesToSolo: false,
                sex: 'male',
            },
            createdAt: 1,
            updatedAt: 1,
        }),
    ),
    http.get('*/groups', () => HttpResponse.json({ items: [], nextCursor: null })),
    http.get('*/users/known-users', () => HttpResponse.json({ friends: [] })),
    http.get('*/currency-rates', () =>
        HttpResponse.json({ base: 'USD', rates: {}, timestamp: 0, fetchedAt: 0, stale: false }),
    ),
    http.get('*/dashboard/balances', () => HttpResponse.json({ balances: {} })),
    http.get('*/users/self/activity-previews', () =>
        HttpResponse.json({ items: [], nextCursor: null }),
    ),
];

/**
 * An msw (v3) server for one test file, with `defaultMswHandlers`. `onUnhandledFrame: 'error'`:
 * any other request without a handler is logged with `console.error` and fails as a network error
 * in the code under test (it is never sent to the real network); that does not fail the test by
 * itself, the test's own expectations do. Handlers added with `server.use(...)` are reset after
 * each test (the defaults stay).
 */
export const setupMswServer = (): ReturnType<typeof setupServer> => {
    const server = setupServer(...defaultMswHandlers);

    beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
    afterEach(() => server.resetHandlers());
    afterAll(() => server.close());

    return server;
};
