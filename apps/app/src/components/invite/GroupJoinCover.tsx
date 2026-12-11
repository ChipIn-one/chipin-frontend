import { useState } from 'react';

import type { GroupType } from 'entities/groups';

import { Image } from 'basics/Image';
import { DefaultGroupCover } from 'components/group-type-picker';

import styles from './GroupJoinCover.module.css';

interface Props {
    /** The uploaded cover; null or one that fails to load: the type's default cover (GRP-019). */
    coverUrl: string | null;
    /** The group type for the default cover; null (until chipin-backend#327) reads as OTHER. */
    type: GroupType | null;
    /** `band`: the phone, edge to edge under the header (98); `card`: the top of the card (120). */
    placement: 'band' | 'card';
}

/**
 * #1289 (o1180 board h): the group cover on the JoinScreen. Decorative: the title names the group.
 * While the preview loads the caller shows the default cover's band (a skeleton of the same size).
 */
const GroupJoinCover = ({ coverUrl, type, placement }: Props) => {
    const [failedUrl, setFailedUrl] = useState<string | null>(null);
    const hasPhoto = coverUrl !== null && failedUrl !== coverUrl;

    return (
        <div
            className={styles.root}
            data-placement={placement}
            data-cover-photo={hasPhoto}
            aria-hidden
        >
            {hasPhoto ? (
                <Image
                    className={styles.image}
                    src={coverUrl}
                    alt=""
                    width="100%"
                    height="100%"
                    hasSkeleton={false}
                    fallback={null}
                    onError={() => setFailedUrl(coverUrl)}
                />
            ) : (
                <DefaultGroupCover type={type} />
            )}
        </div>
    );
};

export { GroupJoinCover };
