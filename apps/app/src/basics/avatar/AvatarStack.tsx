import { useTranslation } from 'react-i18next';

import { cx } from 'helpers/cx';

import { Avatar } from './Avatar';

import styles from './AvatarStack.module.css';

interface AvatarStackPerson {
    id: string;
    displayName: string;
    picture?: string | null;
}

interface AvatarStackProps {
    people: AvatarStackPerson[];
    /** Avatars shown before the "+N" counter. */
    max?: number;
    size?: 24 | 32;
    className?: string;
}

/**
 * Overlapping avatars (#1013, Comp-Lists "stack 24 / 32, max 3 + +N"): up to `max` people in order,
 * then one "+N" counter for the rest. The stack is one `role="img"` named by the shown names and
 * the hidden count ("Alex, Sam, Jordan and 1 more"); the avatars inside are decorative.
 */
const AvatarStack = ({ people, max = 3, size = 24, className }: AvatarStackProps) => {
    const { t } = useTranslation('common');
    const shown = people.slice(0, max);
    const hiddenCount = people.length - shown.length;

    if (shown.length === 0) {
        return null;
    }

    const names = shown.map(person => person.displayName).join(t('members.namesSeparator'));
    const label =
        hiddenCount > 0
            ? t('members.stackLabelMore', { names, count: hiddenCount })
            : t('members.stackLabel', { names });

    return (
        <span className={cx(styles.root, className)} data-size={size} role="img" aria-label={label}>
            {shown.map(person => (
                <Avatar
                    key={person.id}
                    className={styles.item}
                    name={person.displayName}
                    src={person.picture}
                    seed={person.id}
                    size={size}
                    decorative
                />
            ))}
            {hiddenCount > 0 ? (
                <span className={cx(styles.item, styles.more)} aria-hidden="true">
                    {t('members.overflow', { count: hiddenCount })}
                </span>
            ) : null}
        </span>
    );
};

export { AvatarStack, type AvatarStackPerson, type AvatarStackProps };
