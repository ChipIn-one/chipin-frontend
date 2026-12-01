import { useId, useState } from 'react';
import { Flex, Heading, Text } from '@radix-ui/themes';
import { ChevronDownIcon, InfoIcon, Share2Icon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Group } from 'entities/groups';
import { useGroupInvite } from 'hooks/pwaHooks';
import { usePullToRefresh } from 'hooks/usePullToRefresh';

import { Button } from 'basics/buttons';
import { PullToRefresh } from 'basics/pull-to-refresh';
import { RefreshErrorRow } from 'components/refresh-error-row';

import { EmptyGroupScene } from './EmptyGroupScene';
import { GroupSettingsTab } from './GroupSettingsTab';

import styles from './GroupNextStep.module.css';

interface Props {
    group: Group;
    /** Reads the group again (pull to refresh), as on the Expenses tab: a second member shows. */
    onRefresh: () => Promise<unknown>;
    /** A refetch failed: a Retry line above the next step. */
    hasRefreshError?: boolean;
}

/**
 * DSH-017 (board 3 a of #1069): a resolved group with one member shows this one next step in
 * place of the group tabs: the #763 empty-group scene, the `Next step` eyebrow, the title, the
 * reason, the note and one primary Invite people (native share, else copy the group's own link;
 * the invite sheet of #1036 replaces it later). The group settings stay reachable through the
 * Settings disclosure under it. M3: empty state; iOS: ContentUnavailableView style.
 */
const GroupNextStep = ({ group, onRefresh, hasRefreshError = false }: Props) => {
    const { t } = useTranslation(['group']);
    const invite = useGroupInvite(group);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const pullToRefresh = usePullToRefresh(onRefresh);
    const titleId = useId();
    const settingsId = useId();

    const onInvitePeople = (): Promise<void> =>
        invite.isNativeShareSupported ? invite.onShare() : invite.onCopyLink();

    return (
        <PullToRefresh onRefresh={pullToRefresh.onRefresh} disabled={pullToRefresh.isDisabled}>
            {hasRefreshError && <RefreshErrorRow onRetry={() => void onRefresh()} />}
            <Flex direction="column" gap="5">
                <section
                    className={styles.root}
                    aria-labelledby={titleId}
                    data-testid="group-next-step"
                >
                    <EmptyGroupScene className={styles.scene} />
                    <Text as="p" className={styles.eyebrow}>
                        {t('solo.eyebrow')}
                    </Text>
                    <Heading as="h2" id={titleId} align="center" className={styles.title}>
                        {t('solo.title')}
                    </Heading>
                    <Text as="p" align="center" className={styles.reason}>
                        {t('solo.description')}
                    </Text>
                    <Text as="p" className={styles.note}>
                        <InfoIcon aria-hidden="true" className={styles.noteIcon} />
                        {t('solo.note')}
                    </Text>
                    <Button
                        className={styles.action}
                        variant="primary"
                        fullWidth
                        leadingIcon={<Share2Icon aria-hidden="true" />}
                        onClick={() => void onInvitePeople()}
                    >
                        {t('solo.invite')}
                    </Button>
                </section>

                {/* The tabs are hidden while the group has one member: edit, leave and delete stay
                reachable here. */}
                <Flex direction="column" gap="4">
                    <Button
                        variant="tertiary"
                        aria-expanded={isSettingsOpen}
                        aria-controls={settingsId}
                        onClick={() => setIsSettingsOpen(open => !open)}
                    >
                        {t('page.tabs.settings')}
                        <ChevronDownIcon
                            aria-hidden="true"
                            className={styles.chevron}
                            data-open={isSettingsOpen}
                        />
                    </Button>
                    <div id={settingsId} hidden={!isSettingsOpen}>
                        {isSettingsOpen ? <GroupSettingsTab group={group} /> : null}
                    </div>
                </Flex>
            </Flex>
        </PullToRefresh>
    );
};

export { GroupNextStep };
