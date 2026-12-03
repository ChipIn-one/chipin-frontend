import { Skeleton } from '@radix-ui/themes';
import { UserIcon, UsersIcon } from 'lucide-react';
import { Avatar as AvatarPrimitive } from 'radix-ui';

import { cx } from 'helpers/cx';

import { avatarColor, avatarInitials } from './avatarFallback';

import styles from './Avatar.module.css';

/**
 * 40 in rows, 32 in compact rows and selects, 24 in stacks and inline, 52 in the FriendPicker grid
 * (#1101), 64 hero; 128 only for the photo upload preview, which no design covers.
 */
type AvatarSize = 24 | 32 | 40 | 52 | 64 | 128;

/** A user is a circle, a group a rounded square. */
type AvatarKind = 'user' | 'group';

interface AvatarProps {
    /** The user's display name or the group's name: the initials and the accessible name. */
    name?: string;
    /** The photo or cover; while it loads, or if it fails, the initials show. */
    src?: string | null;
    /** Seeds the initials colour: the user or group id. Defaults to `name`. */
    seed?: string;
    kind?: AvatarKind;
    size?: AvatarSize;
    isLoading?: boolean;
    /**
     * Hides the avatar from assistive technology. Use it when the name is visible next to the
     * avatar (a list row, a select item), so a screen reader does not hear the name twice.
     */
    decorative?: boolean;
    /** Replaces `name` as the accessible name (the activity feed's "Performed by …"). */
    alt?: string;
    className?: string;
    'data-testid'?: string;
}

/**
 * The one avatar (#1013, Comp-Lists "Avatar 24 / 32 / 40 / 64"): the photo, else two initials on
 * the colour seeded by the id (`--cp-avatar-<color>-*`), else an icon when there is no name; a
 * skeleton while loading. The root is one `role="img"` named by `alt` or `name` in every state;
 * `decorative` (or no name at all) hides it instead.
 */
const Avatar = ({
    name = '',
    src,
    seed,
    kind = 'user',
    size = 40,
    isLoading = false,
    decorative = false,
    alt,
    className,
    'data-testid': testId,
}: AvatarProps) => {
    if (isLoading) {
        return (
            <Skeleton>
                <span
                    className={cx(styles.root, className)}
                    data-kind={kind}
                    data-size={size}
                    data-testid={testId}
                    aria-hidden="true"
                />
            </Skeleton>
        );
    }

    const label = alt ?? name;
    const isHidden = decorative || !label;
    const initials = avatarInitials(name);
    const EmptyIcon = kind === 'group' ? UsersIcon : UserIcon;

    return (
        <AvatarPrimitive.Root
            className={cx(styles.root, className)}
            data-kind={kind}
            data-size={size}
            data-color={avatarColor(seed ?? name)}
            data-testid={testId}
            {...(isHidden ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label })}
        >
            {src ? (
                // The root carries the name; the photo inside it adds nothing to announce.
                <AvatarPrimitive.Image className={styles.image} src={src} alt="" />
            ) : null}
            <AvatarPrimitive.Fallback className={styles.fallback}>
                {initials || <EmptyIcon className={styles.icon} aria-hidden />}
            </AvatarPrimitive.Fallback>
        </AvatarPrimitive.Root>
    );
};

export { Avatar, type AvatarKind, type AvatarProps, type AvatarSize };
