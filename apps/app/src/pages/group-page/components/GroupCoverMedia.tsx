import { Image } from 'basics/Image';
import { DefaultGroupCover } from 'components/group-type-picker';

import type { GroupCover } from './useGroupCover';

import styles from './GroupCoverMedia.module.css';

interface Props {
    cover: GroupCover;
    /**
     * Where the default cover's art starts: `header` (the phone header) below the top safe area,
     * so the on-cover TopBar sits over it; `card` (the desktop card) at the top.
     */
    placement: 'header' | 'card';
}

/**
 * GRP-018: the layers behind the group header's text. With an uploaded cover: the photo fades in
 * over a gradient backdrop and the scrim lies over it. GRP-019: without one, or once it fails
 * (here or in another view of the same cover), the type's default cover: its band fills the
 * header at once and the 4:1 art (lazy) lies at the top, no scrim. Decorative: the group name
 * heading is next to it. The parent is positioned.
 */
const GroupCoverMedia = ({ cover, placement }: Props) =>
    cover.src && cover.tone === 'photo' ? (
        <>
            <div className={styles.backdrop} aria-hidden />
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
            <div className={styles.scrim} aria-hidden />
        </>
    ) : (
        <DefaultGroupCover
            type={cover.defaultType}
            className={styles.defaultCover}
            artClassName={placement === 'header' ? styles.artHeader : styles.artCard}
        />
    );

export { GroupCoverMedia };
