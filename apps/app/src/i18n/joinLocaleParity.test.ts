import { expect, test } from 'vitest';

import enFriends from './locales/en/friends.json';
import enGroup from './locales/en/group.json';
import ruFriends from './locales/ru/friends.json';
import ruGroup from './locales/ru/group.json';

const JOIN_KEYS = [
    'cancel',
    'confirm',
    'description',
    'goHome',
    'invalidDescription',
    'invalidTitle',
    'retry',
    'sessionLoadError',
    'title',
];

// #1289: the group JoinScreen also names the group, its member count (plural) and a failed preview.
const GROUP_ONLY_JOIN_KEYS = ['previewError', 'titleUnknown'];
const GROUP_PLURAL_JOIN_KEYS = {
    en: ['members_one', 'members_other'],
    ru: ['members_few', 'members_many', 'members_one', 'members_other'],
};

const LOCALES = {
    en: { friends: enFriends, group: enGroup },
    ru: { friends: ruFriends, group: ruGroup },
};

test.each(Object.entries(LOCALES))(
    '%s has every join.* key in group and friends',
    (locale, namespaces) => {
        const pluralKeys = locale === 'ru' ? GROUP_PLURAL_JOIN_KEYS.ru : GROUP_PLURAL_JOIN_KEYS.en;

        expect(Object.keys(namespaces.friends.join).sort()).toEqual(JOIN_KEYS);
        expect(Object.keys(namespaces.group.join).sort()).toEqual(
            [...JOIN_KEYS, ...GROUP_ONLY_JOIN_KEYS, ...pluralKeys].sort(),
        );

        for (const { join } of [namespaces.group, namespaces.friends]) {
            for (const value of Object.values(join)) {
                expect(value.trim()).not.toBe('');
            }
        }
    },
);

test.each(Object.entries(LOCALES))(
    '#1289 %s group join title names the group and the member count is plural',
    (_locale, { group }) => {
        expect(group.join.title).toContain('{{groupName}}');
        for (const [key, value] of Object.entries(group.join)) {
            if (key.startsWith('members_')) {
                expect(value).toContain('{{count}}');
            }
        }
    },
);
