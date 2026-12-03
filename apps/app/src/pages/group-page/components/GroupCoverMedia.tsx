import { Image } from 'basics/Image';

import type { GroupCover } from './useGroupCover';

import styles from './GroupCoverMedia.module.css';

interface Props {
    cover: GroupCover;
}

/**
 * GRP-018: the layers behind the group header's text. The gradient fallback paints first, the
 * photo fades in over it and a failed photo leaves it (no "No image" text); the scrim lies over a
 * photo only. Decorative: the group name heading is next to it. The parent is positioned.
 */
const GroupCoverMedia = ({ cover }: Props) => (
    <>
        <div className={styles.fallback} aria-hidden />
        {/* A failed photo (here or in another view of the same cover) is gone everywhere. */}
        {cover.src && cover.tone === 'photo' ? (
            <Image
                className={styles.image}
                src={cover.src}
                alt=""
                width="100%"
                height="100%"
                hasSkeleton={false}
                fallback={null}
                onError={cover.onError}
            />
        ) : null}
        {cover.tone === 'photo' ? <div className={styles.scrim} aria-hidden /> : null}
    </>
);

export { GroupCoverMedia };
