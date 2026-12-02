import { useId, useState } from 'react';
import { Flex } from '@radix-ui/themes';
import { ChevronDownIcon, Share2Icon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Group } from 'entities/groups';
import { useGroupInvite } from 'hooks/pwaHooks';
import { usePullToRefresh } from 'hooks/usePullToRefresh';

import { Button } from 'basics/buttons';
import { PullToRefresh } from 'basics/pull-to-refresh';
import { OnboardingCard } from 'components/onboarding-card';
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
 * Edit or leave group disclosure under it (#1160). Built on OnboardingCard `surface="group"` (#1016). M3: empty state; iOS: ContentUnavailableView style.
 */
const GroupNextStep = ({ group, onRefresh, hasRefreshError = false }: Props) => {
    const { t } = useTranslation(['group']);
    const invite = useGroupInvite(group);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const pullToRefresh = usePullToRefresh(onRefresh);
    const settingsId = useId();

    const onInvitePeople = (): Promise<void> =>
        invite.isNativeShareSupported ? invite.onShare() : invite.onCopyLink();

    return (
        <PullToRefresh onRefresh={pullToRefresh.onRefresh} disabled={pullToRefresh.isDisabled}>
            {hasRefreshError && <RefreshErrorRow onRetry={() => void onRefresh()} />}
            <Flex direction="column" gap="5">
                <OnboardingCard
                    surface="group"
                    art={<EmptyGroupScene />}
                    eyebrow={t('solo.eyebrow')}
                    title={t('solo.title')}
                    body={t('solo.description')}
                    note={t('solo.note')}
                    primaryAction={
                        <Button
                            variant="primary"
                            fullWidth
                            leadingIcon={<Share2Icon aria-hidden="true" />}
                            onClick={() => void onInvitePeople()}
                        >
                            {t('solo.invite')}
                        </Button>
                    }
                    data-testid="group-next-step"
                />

                {/* The tabs are hidden while the group has one member: edit, leave and delete stay
                reachable here. */}
                <Flex direction="column" gap="4">
                    <Button
                        variant="tertiary"
                        aria-expanded={isSettingsOpen}
                        aria-controls={settingsId}
                        onClick={() => setIsSettingsOpen(open => !open)}
                    >
                        {t('solo.editOrLeave')}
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
