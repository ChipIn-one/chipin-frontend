import { describe, expect, test } from 'vitest';

import { uuidV5 } from './uuidV5';

// RFC 9562 namespaces.
const DNS = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';
const URL_NAMESPACE = '6ba7b811-9dad-11d1-80b4-00c04fd430c8';

describe('uuidV5', () => {
    test.each([
        // RFC 9562 Appendix A.4.
        ['www.example.com', DNS, '2ed6657d-e927-568b-95e1-2665a8aea6a2'],
        // As the `uuid` package and Python's uuid5 give them.
        ['python.org', DNS, '886313e1-3b8a-5372-9b90-0c9aee199e5d'],
        ['http://python.org/', URL_NAMESPACE, '4c565f0d-3f5a-5890-b41b-20cf47701c5e'],
    ])('the known value of %s', (name, namespace, expected) => {
        expect(uuidV5(name, namespace)).toBe(expected);
    });

    test.each([
        ['x'.repeat(200), 'ddcc691a-b8e2-53e5-b059-6a232874b2eb'],
        ['Счёт ☕', '5b81f485-8c2d-5df6-b367-846502bd967a'],
    ])(
        'a name longer than one SHA-1 block, or UTF-8 (%#), as Python uuid5 gives it',
        (name, expected) => {
            expect(uuidV5(name, DNS)).toBe(expected);
        },
    );

    test('a namespace that is not a UUID throws', () => {
        expect(() => uuidV5('name', 'not-a-uuid')).toThrow('Not a UUID');
    });
});
