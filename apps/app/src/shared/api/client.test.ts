import type { AxiosAdapter, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { AxiosError, AxiosHeaders, CanceledError } from 'axios';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

import { createWireAmount, currencyCode, isWireAmount, moneyFromWire } from 'shared/money';
import { TEST_INVITE_TOKEN } from 'test/fixtures/inviteToken';

import type { Body, Op } from './client';
import {
    api,
    ApiError,
    ApiResponseFormatError,
    InvalidPathSegmentError,
    isNetworkError,
    publicApi,
} from './client';
import {
    type ApiAuthSession,
    apiInstance,
    EXPECTED_TOKEN_SUBJECT_CONFIG_KEY,
    initChipInApiInterceptors,
    publicApiInstance,
} from './http';
import { encodePathSegment } from './pathSegment';
import { queryRetry } from './queryClient';
import { parseWireJson, stringifyWireJson } from './wireJson';

vi.mock('@sentry/react', () => ({ captureMessage: vi.fn() }));

// Used only by the interceptor cases at the end (the interceptors are installed there).
const auth = vi.hoisted(() => {
    const state = { token: 'access-token' };

    return {
        state,
        prepareAuthRequest: vi.fn(() => Promise.resolve(state.token)),
        refreshAuthSession: vi.fn(() => {
            state.token = 'next-access-token';
            return Promise.resolve(state.token);
        }),
        onRequestFailure: vi.fn((_error: unknown) => Promise.resolve()),
    };
});

// The auth session the interceptors are installed with (no expected-subject request reaches them).
const authSession: ApiAuthSession = {
    getAccessTokenSubject: () => null,
    getAuthSessionVersion: () => 1,
    hasAuthAccessTokenRotated: () => false,
    isAuthSessionCurrent: () => true,
    isAuthSessionSignedOut: () => false,
    isAuthSessionSwitchedSince: () => false,
    prepareAuthRequest: auth.prepareAuthRequest,
    refreshAuthSession: auth.refreshAuthSession,
};

const UUID = '11111111-1111-1111-1111-111111111111';
const USD = currencyCode('USD');

interface Reply {
    status: number;
    data: string;
    contentType?: string;
}

let reply: Reply;
const adapter = vi.fn<AxiosAdapter>();
const originalAdapter = apiInstance.defaults.adapter;

// A stub transport under the real Axios pipeline: request/response transforms run as in the app.
const respond = (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
    const headers = new AxiosHeaders();

    if (reply.contentType) {
        headers.setContentType(reply.contentType);
    }
    const response: AxiosResponse = {
        data: reply.data,
        status: reply.status,
        statusText: '',
        headers,
        config,
    };

    if (reply.status >= 400) {
        return Promise.reject(
            new AxiosError('Request failed', AxiosError.ERR_BAD_RESPONSE, config, {}, response),
        );
    }
    return Promise.resolve(response);
};

const lastRequest = (): InternalAxiosRequestConfig => {
    const call = adapter.mock.calls[adapter.mock.calls.length - 1];

    if (!call) {
        throw new Error('no request was sent');
    }
    return call[0];
};

beforeEach(() => {
    reply = { status: 200, data: '{}', contentType: 'application/json' };
    adapter.mockImplementation(respond);
    apiInstance.defaults.adapter = adapter;
});

afterEach(() => {
    apiInstance.defaults.adapter = originalAdapter;
});

// Spec 03 §2.3 C3-07: the outbox names the token subject its request must carry; nothing else does.
test('expectedTokenSubject reaches the interceptors as a config field, only when given', async () => {
    await api('delete', '/ledger/entries/{id}', {
        params: { id: UUID },
        expectedTokenSubject: 'user-1',
    });
    expect(Reflect.get(lastRequest(), EXPECTED_TOKEN_SUBJECT_CONFIG_KEY)).toBe('user-1');

    await api('delete', '/ledger/entries/{id}', { params: { id: UUID } });
    expect(Reflect.has(lastRequest(), EXPECTED_TOKEN_SUBJECT_CONFIG_KEY)).toBe(false);
});

describe('{param} substitution through encodePathSegment (cases of api/apiPath.test.ts)', () => {
    test.each([UUID, TEST_INVITE_TOKEN, 'group-1', 'activity-parent'])(
        'keeps legitimate segment %s unchanged',
        async segment => {
            expect(encodePathSegment(segment)).toBe(segment);
            await api('get', '/groups/{groupId}/activities', { params: { groupId: segment } });
            expect(lastRequest().url).toBe(`/groups/${segment}/activities`);
        },
    );

    test.each(['..', '.', '', '/', '%', 'a/b', '../x', 'a%2Fb', 'a.b', 'a\\b', 'a b'])(
        'rejects unsafe segment %j with a rejected InvalidPathSegmentError and no request',
        async segment => {
            let result: Promise<unknown> | undefined;

            expect(() => {
                result = api('get', '/groups/{groupId}/activities', {
                    params: { groupId: segment },
                });
            }).not.toThrow();
            await expect(result).rejects.toBeInstanceOf(InvalidPathSegmentError);
            expect(adapter).not.toHaveBeenCalled();
        },
    );

    test('rejects a missing parameter instead of sending the segment "undefined"', async () => {
        await expect(
            api('get', '/groups/{groupId}/activities', {
                params: {} as { groupId: string },
            }),
        ).rejects.toBeInstanceOf(InvalidPathSegmentError);
        expect(adapter).not.toHaveBeenCalled();
    });

    test('a safe integer param is accepted; other numbers and inherited keys are rejected', async () => {
        await api('get', '/groups/{groupId}/activities', {
            params: { groupId: 42 } as unknown as { groupId: string },
        });
        expect(lastRequest().url).toBe('/groups/42/activities');

        for (const params of [
            { groupId: 1.5 },
            { groupId: 2 ** 53 },
            Object.create({ groupId: 'g' }),
        ]) {
            await expect(
                api('get', '/groups/{groupId}/activities', {
                    params: params as { groupId: string },
                }),
            ).rejects.toBeInstanceOf(InvalidPathSegmentError);
        }
        expect(adapter).toHaveBeenCalledTimes(1);
    });

    test('does not leak the rejected segment value in the error message', async () => {
        const secret = '../secret-token/members';
        const error: unknown = await api('get', '/groups/{groupId}/activities', {
            params: { groupId: secret },
        }).catch((caught: unknown) => caught);

        expect(error).toBeInstanceOf(InvalidPathSegmentError);
        expect(String(error)).toBe('InvalidPathSegmentError: Invalid API path segment');
    });

    test('builds multi-segment paths and passes the query', async () => {
        await api('get', '/groups/{groupId}/activities/{parentActivityId}/children', {
            params: { groupId: UUID, parentActivityId: 'activity-parent' },
        });
        expect(lastRequest().url).toBe(`/groups/${UUID}/activities/activity-parent/children`);

        await api('get', '/groups/{groupId}/activities', {
            params: { groupId: UUID },
            query: { limit: 10, category: 'expense' },
        });
        expect(lastRequest().params).toEqual({ limit: 10, category: 'expense' });
    });
});

describe('the lossless transport per request', () => {
    test('a JSON response is parsed from text: money becomes a WireAmount, not a number', async () => {
        reply.data = '{"items":[{"id":"e1","amount":899999999999.9997}],"nextCursor":null}';
        const page = await api('get', '/groups/{groupId}/activities', {
            params: { groupId: UUID },
        });
        const [item] = (page as unknown as { items: { amount: unknown }[] }).items;

        expect(isWireAmount(item?.amount)).toBe(true);
        expect(isWireAmount(item?.amount) ? moneyFromWire(item.amount, USD).minor : undefined).toBe(
            8999999999999997n,
        );
    });

    test('a JSON body is written with the WireAmount literal and the JSON content type', async () => {
        reply = { status: 201, data: '{"id":"e1"}', contentType: 'application/json' };
        const body = {
            amount: createWireAmount('899999999999.9997'),
            sharingMode: { type: 'PERCENTAGE', percentageShares: { u1: '100' } },
        } as unknown as Body<Op<'/ledger/entries', 'post'>>;

        await expect(api('post', '/ledger/entries', { body })).resolves.toEqual({ id: 'e1' });
        const request = lastRequest();

        expect(request.data).toBe(
            '{"amount":899999999999.9997,"sharingMode":{"type":"PERCENTAGE","percentageShares":{"u1":100}}}',
        );
        expect(request.headers.getContentType()).toBe('application/json');
    });

    test('a 204 response passes through as is', async () => {
        reply = { status: 204, data: '' };

        await expect(api('delete', '/ledger/entries/{id}', { params: { id: UUID } })).resolves.toBe(
            '',
        );
    });

    test.each([
        ['a non-JSON 2xx body', '<html>ok</html>', 'text/html'],
        ['a malformed JSON 2xx body', '{"items":', 'application/json'],
    ])('%s is rejected with ApiResponseFormatError', async (_name, data, contentType) => {
        reply = { status: 200, data, contentType };

        await expect(
            api('get', '/groups/{groupId}/activities', { params: { groupId: UUID } }),
        ).rejects.toMatchObject({ name: 'ApiResponseFormatError', status: 200 });
        await expect(
            api('get', '/groups/{groupId}/activities', { params: { groupId: UUID } }),
        ).rejects.toBeInstanceOf(ApiResponseFormatError);
    });

    test.each(['', '  \n'])(
        'a 2xx with an empty or whitespace body %j resolves (kick: 200, no content)',
        async data => {
            reply = { status: 200, data, contentType: 'application/json' };

            await expect(
                api('post', '/groups/{id}/members/{userId}/kick', {
                    params: { id: UUID, userId: UUID },
                }),
            ).resolves.toBe(data);
        },
    );

    test('an application/*+json body is parsed losslessly too', async () => {
        reply = { status: 200, data: '{"amount":1.5}', contentType: 'application/vnd.api+json' };
        const page: unknown = await api('get', '/groups/{groupId}/activities', {
            params: { groupId: UUID },
        });

        expect(page).toEqual({ amount: createWireAmount('1.5') });
    });

    test('a FormData body reaches the adapter as FormData with the multipart header', async () => {
        const form = new FormData();

        form.append('file', new Blob(['x']), 'a.png');
        reply.data = '{"id":"g1"}';
        await api('put', '/groups/{id}/cover', { params: { id: UUID }, body: form });
        const request = lastRequest();

        expect(request.data).toBe(form);
        expect(request.headers.getContentType()).toBe('multipart/form-data');
    });

    test('a caller-supplied Content-Type overrides the multipart default', async () => {
        const form = new FormData();

        form.append('file', new Blob(['x']), 'a.png');
        reply.data = '{"id":"g1"}';
        await api('put', '/groups/{id}/cover', {
            params: { id: UUID },
            body: form,
            headers: { 'Content-Type': 'multipart/form-data; boundary=custom' },
        });
        const request = lastRequest();

        expect(request.data).toBe(form);
        expect(request.headers.getContentType()).toBe('multipart/form-data; boundary=custom');
    });

    test('the legacy apiInstance without api() still parses with JSON.parse into numbers', async () => {
        reply.data = '{"amount":85.5}';
        const response = await apiInstance.get<{ amount: unknown }>('/legacy');

        expect(response.data.amount).toBe(85.5);
        expect(apiInstance.defaults.transformResponse).not.toContain(parseWireJson);
        expect(apiInstance.defaults.transformRequest).not.toContain(stringifyWireJson);
    });
});

describe('ApiError', () => {
    test('an error response becomes ApiError { status, code, details }', async () => {
        reply = {
            status: 400,
            data: '{"code":"VALIDATION.FAILED","details":{"amount":"too large"}}',
            contentType: 'application/json',
        };
        const error: unknown = await api('post', '/ledger/entries', {
            body: {} as Body<Op<'/ledger/entries', 'post'>>,
        }).catch((caught: unknown) => caught);

        expect(error).toBeInstanceOf(ApiError);
        expect(error).toMatchObject({
            status: 400,
            code: 'VALIDATION.FAILED',
            details: { amount: 'too large' },
            current: undefined,
        });
    });

    test('a 409 version conflict carries current with WireAmount money (error body is lossless)', async () => {
        reply = {
            status: 409,
            data: '{"code":"LEDGER.VERSION_CONFLICT","current":{"id":"e1","amount":365963032346.3555,"version":4}}',
            contentType: 'application/json',
        };
        const error: unknown = await api('get', '/ledger/entries/{id}', {
            params: { id: UUID },
        }).catch((caught: unknown) => caught);

        expect(error).toBeInstanceOf(ApiError);
        const current = (error as ApiError).current as { amount: unknown; version: unknown };

        expect(current.version).toBe(4);
        expect(
            isWireAmount(current.amount) ? moneyFromWire(current.amount, USD).minor : undefined,
        ).toBe(3659630323463555n);
    });

    test('BAL-037 a 409 unsettled-debts rejection carries blockingDebts with WireAmount money', async () => {
        reply = {
            status: 409,
            data: '{"code":"GROUP.UNSETTLED_DEBTS_WITH_NON_KNOWN_USERS","blockingDebts":[{"debtorId":"a","creditorId":"b","amount":42.7500,"currency":"USD"}]}',
            contentType: 'application/json',
        };
        const error: unknown = await api('post', '/groups/{id}/leave', {
            params: { id: UUID },
            body: {},
        }).catch((caught: unknown) => caught);

        expect(error).toBeInstanceOf(ApiError);
        expect(error).toMatchObject({ status: 409, current: undefined });
        const [debt] = (error as ApiError).blockingDebts as { amount: unknown }[];

        expect(
            debt && isWireAmount(debt.amount) ? moneyFromWire(debt.amount, USD).minor : undefined,
        ).toBe(427500n);
    });

    test('blockingDebts is read only from its own 409 code', async () => {
        reply = {
            status: 409,
            data: '{"code":"SYSTEM.CONFLICT","blockingDebts":[]}',
            contentType: 'application/json',
        };
        const error: unknown = await api('post', '/groups/{id}/leave', {
            params: { id: UUID },
            body: {},
        }).catch((caught: unknown) => caught);

        expect(error).toBeInstanceOf(ApiError);
        expect((error as ApiError).blockingDebts).toBeUndefined();
    });

    test('an HTML 502 keeps its status; a network error is rejected as Axios gives it', async () => {
        reply = { status: 502, data: '<html>Bad gateway</html>', contentType: 'text/html' };
        await expect(
            api('get', '/ledger/entries/{id}', { params: { id: UUID } }),
        ).rejects.toMatchObject({ status: 502, code: undefined });

        const network = new AxiosError('Network Error', AxiosError.ERR_NETWORK);

        adapter.mockRejectedValueOnce(network);
        await expect(api('get', '/ledger/entries/{id}', { params: { id: UUID } })).rejects.toBe(
            network,
        );
    });
});

describe('through the installed interceptors (auth refresh, connectivity classification)', () => {
    beforeAll(() => {
        initChipInApiInterceptors(authSession, vi.fn(), auth.onRequestFailure);
    });

    afterAll(() => {
        apiInstance.interceptors.request.clear();
        apiInstance.interceptors.response.clear();
    });

    test('401 then 200: the retry resends the identical body and the result keeps WireAmount', async () => {
        const replies: Reply[] = [
            { status: 401, data: '{"code":"AUTH.UNAUTHORIZED"}', contentType: 'application/json' },
            {
                status: 201,
                data: '{"id":"e1","amount":899999999999.9997}',
                contentType: 'application/json',
            },
        ];

        adapter.mockImplementation(config => {
            reply = replies.shift() ?? reply;
            return respond(config);
        });
        const body = { amount: createWireAmount('899999999999.9997') } as unknown as Body<
            Op<'/ledger/entries', 'post'>
        >;
        const result: unknown = await api('post', '/ledger/entries', { body });
        const [first, second] = adapter.mock.calls.map(([config]) => config);

        expect(auth.refreshAuthSession).toHaveBeenCalledOnce();
        expect(adapter).toHaveBeenCalledTimes(2);
        expect(first?.data).toBe('{"amount":899999999999.9997}');
        expect(second?.data).toBe(first?.data);
        expect(second?.headers.Authorization).toBe('Bearer next-access-token');
        expect(result).toEqual({ id: 'e1', amount: createWireAmount('899999999999.9997') });
    });

    test('an HTML 502 goes through the connectivity callback and is rejected as ApiError 502', async () => {
        auth.onRequestFailure.mockClear();
        reply = { status: 502, data: '<html>Bad gateway</html>', contentType: 'text/html' };

        await expect(
            api('get', '/ledger/entries/{id}', { params: { id: UUID } }),
        ).rejects.toMatchObject({ name: 'ApiError', status: 502, code: undefined });
        expect(auth.onRequestFailure).toHaveBeenCalledOnce();
        expect(auth.onRequestFailure.mock.calls[0]?.[0]).toMatchObject({
            response: { status: 502 },
        });
    });
});

describe('isNetworkError', () => {
    test('is true only for an Axios error without a response that is not a cancellation', () => {
        const response: AxiosResponse = {
            data: '',
            status: 503,
            statusText: '',
            headers: new AxiosHeaders(),
            config: { headers: new AxiosHeaders() },
        };

        expect(isNetworkError(new AxiosError('Network Error', AxiosError.ERR_NETWORK))).toBe(true);
        expect(isNetworkError(new AxiosError('timeout', AxiosError.ECONNABORTED))).toBe(true);
        expect(isNetworkError(new CanceledError())).toBe(false);
        expect(
            isNetworkError(
                new AxiosError('Bad', AxiosError.ERR_BAD_RESPONSE, undefined, {}, response),
            ),
        ).toBe(false);
        expect(isNetworkError(new ApiError({ status: 503, payload: undefined, cause: null }))).toBe(
            false,
        );
        expect(isNetworkError(new TypeError('x'))).toBe(false);
    });

    test('an Axios error raised before any request was sent (setup error) is not a network error', async () => {
        // A real setup error of the installed Axios: the option validator rejects before the adapter.
        const invalidOption: unknown = await apiInstance
            .request({
                url: '/x',
                transitional: { silentJSONParsing: 'yes' as unknown as boolean },
            })
            .catch((caught: unknown) => caught);

        expect(invalidOption).toMatchObject({ code: AxiosError.ERR_BAD_OPTION_VALUE });
        expect(
            invalidOption instanceof AxiosError ? invalidOption.request : 'other',
        ).toBeUndefined();

        const setupErrors = [
            invalidOption,
            new AxiosError('Unknown option x', AxiosError.ERR_BAD_OPTION),
            new AxiosError('options must be an object', AxiosError.ERR_BAD_OPTION_VALUE),
            new AxiosError('Invalid URL', AxiosError.ERR_INVALID_URL),
            new AxiosError('Unsupported protocol ftp:', AxiosError.ERR_BAD_REQUEST),
            // Refused by the adapter after the Request object exists: still never sent.
            new AxiosError('Too large', AxiosError.ERR_BAD_REQUEST, undefined, {}),
            new AxiosError('Adapter not supported', AxiosError.ERR_NOT_SUPPORT, undefined, {}),
        ];

        for (const error of setupErrors) {
            expect(isNetworkError(error)).toBe(false);
            expect(queryRetry(0, error)).toBe(false);
        }
    });

    test('a sent request without a response is a network error and is retried', () => {
        const offline = new AxiosError('Network Error', AxiosError.ERR_NETWORK, undefined, {});
        const refused = new AxiosError('connect ECONNREFUSED', 'ECONNREFUSED', undefined, {});
        const timeout = new AxiosError('timeout', AxiosError.ETIMEDOUT, undefined, {});

        for (const error of [offline, refused, timeout]) {
            expect(isNetworkError(error)).toBe(true);
            expect(queryRetry(0, error)).toBe(true);
        }
        // A transport code without the request object (the fetch adapter without `Request`).
        expect(isNetworkError(new AxiosError('Network Error', AxiosError.ERR_NETWORK))).toBe(true);
    });
});

// The interceptors are installed once per module (`initChipInApiInterceptors` is idempotent): the
// describe above installed them and cleared only the apiInstance ones, so publicApiInstance keeps
// its connectivity response interceptor here, as in the app.
describe('publicApi() for public endpoints', () => {
    const originalPublicAdapter = publicApiInstance.defaults.adapter;

    afterAll(() => {
        publicApiInstance.interceptors.response.clear();
    });

    beforeEach(() => {
        publicApiInstance.defaults.adapter = adapter;
    });

    afterEach(() => {
        publicApiInstance.defaults.adapter = originalPublicAdapter;
    });

    test('sends without the auth interceptors (no token lookup, no Authorization header)', async () => {
        reply = {
            status: 200,
            data: '{"usersCount":1,"groupsCount":2,"expensesCount":3,"settlementsCount":4}',
            contentType: 'application/json',
        };

        await expect(publicApi('get', '/stats')).resolves.toEqual({
            usersCount: 1,
            groupsCount: 2,
            expensesCount: 3,
            settlementsCount: 4,
        });
        expect(auth.prepareAuthRequest).not.toHaveBeenCalled();
        expect(lastRequest().url).toBe('/stats');
        expect(lastRequest().headers.Authorization).toBeUndefined();
    });

    test('a 5xx goes through the connectivity callback and is an ApiError, as with api()', async () => {
        auth.onRequestFailure.mockClear();
        reply = {
            status: 500,
            data: '{"code":"SYSTEM.INTERNAL"}',
            contentType: 'application/json',
        };

        await expect(publicApi('get', '/stats')).rejects.toMatchObject({
            name: 'ApiError',
            status: 500,
            code: 'SYSTEM.INTERNAL',
        });
        expect(auth.onRequestFailure).toHaveBeenCalledOnce();
    });
});

// Type-level checks: never called, only compiled by `tsc -b` (tsconfig.app.json includes the
// tests). Each `@ts-expect-error` fails the typecheck if its line stops being an error.
export const typeChecks = (): void => {
    // @ts-expect-error -- /health defines no PUT (`put?: never`).
    void api('put', '/health');
    // @ts-expect-error -- publicApi() accepts only `security: []` operations; /groups is secured.
    void publicApi('get', '/groups');
    // @ts-expect-error -- /auth/refresh is public only for POST (and defines no GET).
    void publicApi('get', '/auth/refresh');
    // @ts-expect-error -- the required path param is missing (no opts).
    void api('get', '/groups/{groupId}/activities');
    // @ts-expect-error -- the required path param is missing (empty opts).
    void api('get', '/groups/{groupId}/activities', {});
    // @ts-expect-error -- the required body is missing (no opts).
    void api('post', '/ledger/entries');
    // @ts-expect-error -- the required body is missing (empty opts).
    void api('post', '/ledger/entries', { headers: {} });
    // A GET without params compiles without opts.
    void api('get', '/health');
    void api('get', '/dashboard', { signal: new AbortController().signal });
};

test('the type-level checks are compiled', () => {
    expect(typeChecks).toBeTypeOf('function');
});
