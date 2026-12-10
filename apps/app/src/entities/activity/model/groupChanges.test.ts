import { expect, test } from 'vitest';

import { toGroupChanges } from './groupChanges';

const diff = (field: string, oldValue: string | null, newValue: string | null) => ({
    field,
    oldValue,
    newValue,
});

test('ACT-042 a name change keeps its old and new value', () => {
    expect(toGroupChanges([diff('name', 'Lisbon trip', 'Lisbon 2027')])).toEqual([
        { field: 'name', oldValue: 'Lisbon trip', newValue: 'Lisbon 2027' },
    ]);
});

test('ACT-042 an emoji change keeps its old and new value', () => {
    expect(toGroupChanges([diff('emoji', 'train', 'plane')])).toEqual([
        { field: 'emoji', oldValue: 'train', newValue: 'plane' },
    ]);
});

test('ACT-042 a description set, cleared or blank reads an empty side as null', () => {
    expect(
        toGroupChanges([diff('description', null, 'Flights, flat and food\nand the train')]),
    ).toEqual([
        { field: 'description', oldValue: null, newValue: 'Flights, flat and food\nand the train' },
    ]);
    expect(toGroupChanges([diff('description', 'Old', '  ')])).toEqual([
        { field: 'description', oldValue: 'Old', newValue: null },
    ]);
    expect(toGroupChanges([{ field: 'description', newValue: 'New' }])).toEqual([
        { field: 'description', oldValue: null, newValue: 'New' },
    ]);
});

test.each([
    [null, 'https://cdn.test/a.jpg', { change: 'added', newUrl: 'https://cdn.test/a.jpg' }],
    [
        'https://cdn.test/a.jpg',
        'https://cdn.test/b.jpg',
        { change: 'changed', newUrl: 'https://cdn.test/b.jpg' },
    ],
    ['https://cdn.test/a.jpg', null, { change: 'removed' }],
] as const)(
    'ACT-042 a cover change %s → %s keeps only the new picture (#1290)',
    (from, to, expected) => {
        expect(toGroupChanges([diff('coverUrl', from, to)])).toEqual([
            { field: 'cover', ...expected },
        ]);
        expect(toGroupChanges([diff('picture', from, to)])).toEqual([
            { field: 'cover', ...expected },
        ]);
    },
);

test('ACT-042 simplifyDebts reads true and false; any other text is dropped', () => {
    expect(toGroupChanges([diff('simplifyDebts', 'false', 'true')])).toEqual([
        { field: 'simplifyDebts', oldValue: false, newValue: true },
    ]);
    expect(toGroupChanges([diff('simplifyDebts', 'true', 'false')])).toEqual([
        { field: 'simplifyDebts', oldValue: true, newValue: false },
    ]);
    expect(toGroupChanges([diff('simplifyDebts', 'yes', 'no')])).toEqual([]);
    expect(toGroupChanges([diff('simplifyDebts', null, 'true')])).toEqual([]);
});

test('ACT-042 the changes come in the fixed order, whatever the order of the diffs', () => {
    const changes = toGroupChanges([
        diff('simplifyDebts', 'false', 'true'),
        diff('coverUrl', null, 'https://cdn.test/a.jpg'),
        diff('description', null, 'Text'),
        diff('emoji', null, 'plane'),
        diff('name', 'A', 'B'),
    ]);

    expect(changes.map(change => change.field)).toEqual([
        'name',
        'emoji',
        'description',
        'cover',
        'simplifyDebts',
    ]);
});

test('ACT-042 unknown fields, unchanged values and malformed items are skipped', () => {
    expect(
        toGroupChanges([
            diff('type', 'OTHER', 'TRIP'),
            diff('settlementPolicy', 'simplified', 'direct'),
            diff('name', 'Same', 'Same'),
            diff('description', null, ''),
            { field: 42, oldValue: 'a', newValue: 'b' },
            { field: 'name', oldValue: 1, newValue: 'b' },
            null,
            'name',
        ]),
    ).toEqual([]);
});

test('ACT-042 one change per field: the first diff of a field wins', () => {
    expect(toGroupChanges([diff('name', 'A', 'B'), diff('name', 'B', 'C')])).toEqual([
        { field: 'name', oldValue: 'A', newValue: 'B' },
    ]);
});

test('ACT-007 missing or malformed field diffs give no changes', () => {
    expect(toGroupChanges(undefined)).toEqual([]);
    expect(toGroupChanges(null)).toEqual([]);
    expect(toGroupChanges({ field: 'name' })).toEqual([]);
    expect(toGroupChanges([])).toEqual([]);
});
