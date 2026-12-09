import { useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar } from '@radix-ui/themes';
import { ChevronRightIcon, InfoIcon, SettingsIcon, Share2Icon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Group } from 'entities/groups';
import { usePullToRefresh } from 'hooks/usePullToRefresh';
import { selectIsInviteShared, useInviteSharedStore } from 'store/inviteSharedStore';
import { usePinnedPrimary } from 'store/pinnedPrimaryStore';

import { Button } from 'basics/buttons';
import { List, ListRow } from 'basics/list';
import { Sheet } from 'basics/overlays';
import { PullToRefresh } from 'basics/pull-to-refresh';
import { GetStartedGuide } from 'components/get-started-guide';
import { RefreshErrorRow } from 'components/refresh-error-row';

import { GroupDesktopColumns } from './GroupDesktopColumns';
import { GroupInviteRail } from './GroupInviteRail';
import { GroupInviteSheet } from './GroupInviteSheet';
import { GroupSettingsTab } from './GroupSettingsTab';

import styles from './GroupNextStep.module.css';

/** The pinned Share invite link; while it shows the tab-bar FAB stays hidden (one primary). */
const ShareInviteBar = ({ onShare }: { onShare: () => void }) => {
    const { t } = useTranslation(['group']);
    usePinnedPrimary();

    return (
        <div className={styles.bar} data-onboarding-actions>
            <Button
                variant="primary"
                fullWidth
                leadingIcon={<Share2Icon aria-hidden="true" />}
                onClick={onShare}
            >
                {t('inviteSheet.shareLink')}
            </Button>
        </div>
    );
};

interface Props {
    group: Group;
    /** Reads the group again (pull to refresh), as on the Expenses tab: a second member shows. */
    onRefresh: () => Promise<unknown>;
    /** A refetch failed: a Retry line above the next step. */
    hasRefreshError?: boolean;
    /** From `lg`: the Invite people rail card instead of the pinned Share invite link. */
    isDesktop?: boolean;
    /**
     * From `lg`, the Invite people card beside the guide (default). The group page (#1235) puts
     * it in its supporting pane instead.
     */
    hasInviteRail?: boolean;
    /** Opens the group page's one InviteSheet; without it the waiting state mounts its own. */
    onInvite?: () => void;
}

/**
 * DSH-017, the waiting state (#1180 boards o1180-Phone e and o1180-Desktop b): a group with one
 * member and no history shows, in place of the tabs, the Get started guide at 1 of 3 (step 3 says
 * why splitting needs two; step 2 says the link waits for someone to join only once the user
 * shared or copied this group's invite link, #1213: not after Skip for now), the notify note and Group
 * settings as a row (a Sheet with the settings). On a phone and tablet Share invite link is the
 * one primary, pinned above the tab bar, and step 2 opens the InviteSheet too; from `lg` the right
 * rail has the Invite people card. M3: vertical stepper + list + filled button; iOS: inset
 * grouped list with leading status icons + borderedProminent.
 */
const GroupNextStep = ({
    group,
    onRefresh,
    hasRefreshError = false,
    isDesktop = false,
    hasInviteRail = true,
    onInvite,
}: Props) => {
    const { t } = useTranslation(['group']);
    const [isInviteOpen, setIsInviteOpen] = useState(false);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const pullToRefresh = usePullToRefresh(onRefresh);
    const isInviteShared = useInviteSharedStore(selectIsInviteShared(group.id));
    const openInvite = onInvite ?? (() => setIsInviteOpen(true));

    return (
        <PullToRefresh onRefresh={pullToRefresh.onRefresh} disabled={pullToRefresh.isDisabled}>
            {hasRefreshError && <RefreshErrorRow onRetry={() => void onRefresh()} />}
            <div className={styles.root} data-testid="group-next-step">
                <GroupDesktopColumns
                    aside={
                        isDesktop && hasInviteRail ? <GroupInviteRail group={group} /> : undefined
                    }
                >
                    <div className={styles.main}>
                        <GetStartedGuide
                            progress={1}
                            statuses={{
                                ...(isInviteShared ? { 2: t('getStarted.waiting') } : {}),
                                3: t('getStarted.needsTwo'),
                            }}
                            onCurrentStep={isDesktop ? undefined : openInvite}
                        />
                        <p className={styles.note}>
                            <InfoIcon aria-hidden="true" />
                            {t('getStarted.note')}
                        </p>
                        <List className={styles.list}>
                            <ListRow
                                as="button"
                                leading={
                                    <Avatar
                                        size="3"
                                        radius="medium"
                                        variant="soft"
                                        color={PROP_COLOR.neutral}
                                        fallback={<SettingsIcon size={20} aria-hidden />}
                                    />
                                }
                                title={t('getStarted.settings')}
                                titleWeight="regular"
                                trailing={<ChevronRightIcon size={16} aria-hidden />}
                                aria-haspopup="dialog"
                                onClick={() => setIsSettingsOpen(true)}
                            />
                        </List>
                    </div>
                </GroupDesktopColumns>
                {isDesktop ? null : <ShareInviteBar onShare={openInvite} />}
            </div>
            {onInvite ? null : (
                <GroupInviteSheet
                    group={group}
                    open={isInviteOpen}
                    onOpenChange={setIsInviteOpen}
                />
            )}
            <Sheet
                title={t('getStarted.settings')}
                open={isSettingsOpen}
                onOpenChange={setIsSettingsOpen}
            >
                <GroupSettingsTab group={group} />
            </Sheet>
        </PullToRefresh>
    );
};

export { GroupNextStep };
