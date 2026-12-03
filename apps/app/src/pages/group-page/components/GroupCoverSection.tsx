import { Flex, Skeleton } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import type { Group } from 'entities/groups';

import { GroupCoverMedia } from './GroupCoverMedia';
import type { GroupCover } from './useGroupCover';

import styles from './GroupCoverSection.module.css';

interface Props {
    group: Group | null;
    /** The page's cover state (useGroupCover), shared with its on-cover TopBar. */
    cover: GroupCover;
}

/**
 * GRP-018, below `sm`: the edge-to-edge photo header behind the on-cover TopBar (back, invite and
 * more are the bar's): at least 252 high with the top safe area, growing only with its text. The
 * group name (the page heading), the description and the member count on the scrim, or on the
 * type's default cover without a photo (GRP-019; its art below the top safe area, under the bar). GRP-017: a skeleton only while the group is unknown; from
 * `sm` it takes the size of the cover card and its members row.
 */
const GroupCoverSection = ({ group, cover }: Props) => {
    const { t } = useTranslation(['group', 'dashboard']);

    return (
        <>
            <div className={styles.root} data-tone={cover.tone}>
                {group ? (
                    <GroupCoverMedia cover={cover} placement="header" />
                ) : (
                    <Skeleton className={styles.skeleton} width="100%" height="100%" />
                )}

                <div className={styles.content}>
                    <h1 className={styles.title}>
                        <Skeleton loading={!group}>
                            {group?.name || t('page.loadingGroup')}
                        </Skeleton>
                    </h1>
                    {group?.description ? (
                        <p className={styles.description}>{group.description}</p>
                    ) : null}
                    <Skeleton loading={!group}>
                        <p className={styles.members}>
                            {t('dashboard:groupsCard.members', {
                                count: group?.members.length ?? 0,
                            })}
                        </p>
                    </Skeleton>
                </div>
            </div>
            {/* GRP-017 from `sm`: the members row of the cover card layout, while loading. */}
            {group ? null : (
                <div className={styles.skeletonRow} aria-hidden>
                    <Skeleton width="160px" height="24px" />
                    <Flex gap="2">
                        <Skeleton width="120px" height="48px" />
                        <Skeleton width="140px" height="48px" />
                    </Flex>
                </div>
            )}
        </>
    );
};

export { GroupCoverSection };
