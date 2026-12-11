// `GROUP_UPDATED` field diffs (wire `metadata.fieldDiffs`) → the changes the app shows (ACT-042).
// The wire lists every changed field as text; the app shows only the fields it knows, in one fixed
// order, and drops anything it cannot read: a field it does not know (`type`, a future field), a
// diff that changes nothing, a malformed item. Nothing here ever throws.
import type { GroupFieldChange } from './types';

type TextField = 'name' | 'emoji' | 'description';

/** Display order (ACT-042): name, emoji, description, cover, simplify debts. */
const FIELD_ORDER: readonly GroupFieldChange['field'][] = [
    'name',
    'emoji',
    'description',
    'cover',
    'simplifyDebts',
];

const TEXT_FIELDS: readonly string[] = ['name', 'emoji', 'description'] satisfies TextField[];

// The backend names the cover `coverUrl`; `picture` is the name the Issue and older docs use.
const COVER_FIELDS: readonly string[] = ['coverUrl', 'picture'];

interface RawDiff {
    readonly field: string;
    readonly oldValue: string | null;
    readonly newValue: string | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null;

// A blank text is no value: an absent or blank description both read as empty.
const toText = (value: unknown): string | null | undefined => {
    if (value === null || value === undefined) {
        return null;
    }
    if (typeof value !== 'string') {
        return undefined;
    }
    return value.trim() === '' ? null : value;
};

const toRawDiff = (item: unknown): RawDiff | null => {
    if (!isRecord(item) || typeof item.field !== 'string') {
        return null;
    }
    const oldValue = toText(item.oldValue);
    const newValue = toText(item.newValue);

    if (oldValue === undefined || newValue === undefined) {
        return null;
    }
    return { field: item.field, oldValue, newValue };
};

const toBoolean = (value: string | null): boolean | null => {
    if (value === 'true') {
        return true;
    }
    if (value === 'false') {
        return false;
    }
    return null;
};

const isTextField = (field: string): field is TextField => TEXT_FIELDS.includes(field);

const toChange = ({ field, oldValue, newValue }: RawDiff): GroupFieldChange | null => {
    if (oldValue === newValue) {
        return null;
    }
    if (isTextField(field)) {
        return { field, oldValue, newValue };
    }
    if (COVER_FIELDS.includes(field)) {
        if (newValue === null) {
            return { field: 'cover', change: 'removed' };
        }
        return {
            field: 'cover',
            change: oldValue === null ? 'added' : 'changed',
            newUrl: newValue,
        };
    }
    if (field === 'simplifyDebts') {
        const oldFlag = toBoolean(oldValue);
        const newFlag = toBoolean(newValue);

        return oldFlag === null || newFlag === null || oldFlag === newFlag
            ? null
            : { field, oldValue: oldFlag, newValue: newFlag };
    }
    return null;
};

/**
 * The changes of a `GROUP_UPDATED` event the app shows, in display order, one per field (the first
 * diff of a field wins); empty when there are none or `fieldDiffs` is not a list.
 */
export const toGroupChanges = (fieldDiffs: unknown): GroupFieldChange[] => {
    if (!Array.isArray(fieldDiffs)) {
        return [];
    }
    const byField = new Map<GroupFieldChange['field'], GroupFieldChange>();

    for (const item of fieldDiffs) {
        const raw = toRawDiff(item);
        const change = raw && toChange(raw);

        if (change && !byField.has(change.field)) {
            byField.set(change.field, change);
        }
    }
    return FIELD_ORDER.flatMap(field => {
        const change = byField.get(field);

        return change ? [change] : [];
    });
};
