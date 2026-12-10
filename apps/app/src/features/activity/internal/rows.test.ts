import { expect, test } from 'vitest';

import { domainPreview } from 'test/activityFixtures';

import { groupRowsByDay, previewRows } from './rows';

const DAY = 86_400;

const previewOn = (id: string, daysAgo: number) => {
    const preview = domainPreview(id);
    const createdAt = preview.parent.createdAt - daysAgo * DAY;

    return { parent: { ...preview.parent, createdAt }, lastEvent: preview.lastEvent };
};

test('DSH-030 consecutive rows of one day form one group, in feed order', () => {
    const rows = previewRows([previewOn('a', 0), previewOn('b', 0), previewOn('c', 2)]);
    const days = groupRowsByDay(rows);

    expect(days.map(day => day.rows.map(row => row.original.id))).toEqual([['a', 'b'], ['c']]);
    expect(days[0]?.createdAt).toBe(rows[0]?.original.createdAt);
    expect(days[1]?.dateKey).not.toBe(days[0]?.dateKey);
});

test('DSH-030 the day of a row is its chain creation day, not its latest event', () => {
    const preview = previewOn('a', 1);
    const rows = previewRows([
        {
            ...preview,
            lastEvent: { ...preview.lastEvent, createdAt: preview.parent.createdAt + DAY },
        },
        previewOn('b', 1),
    ]);

    expect(groupRowsByDay(rows)).toHaveLength(1);
});

test('DSH-030 no rows, no days', () => {
    expect(groupRowsByDay([])).toEqual([]);
});
