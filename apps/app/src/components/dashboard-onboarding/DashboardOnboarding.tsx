import { useId, useState } from 'react';
import { PlusIcon, UserRoundIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { useIsDesktop } from 'hooks/common';
import { useFriendInvite } from 'hooks/pwaHooks';
import { useRequiresOnline } from 'hooks/useRequiresOnline';
import { useSelfUser } from 'hooks/useSelfUser';

import { Button } from 'basics/buttons';
import { GetStartedGuide } from 'components/get-started-guide';
import { CreateUpdateGroupModal } from 'components/modals/create-update-group-modal';
import { OnlineOnly } from 'components/online-only';

import { EmptyDashboardScene } from './EmptyDashboardScene';

import styles from './DashboardOnboarding.module.css';

/**
 * The Home welcome (DSH-008, DSH-018; #1180 boards o1180-Phone b and o1180-Desktop a): the #763
 * empty-dashboard scene and the localized title, the Get started guide at 0 of 3 (step 1 opens
 * Create group), then the one primary Create group with the group and friend lines; Invite a
 * friend (a 1:1 invite, today's native share or copy) is the tertiary. On a phone the actions are
 * pinned above the tab bar (thumb reach); on desktop Invite a friend is the guide's footer row.
 * Nothing takes the focus on mount. M3: vertical stepper in a card + filled button + text button;
 * iOS: inset grouped list + borderedProminent + plain.
 */
const DashboardOnboarding = () => {
    const { t } = useTranslation(['dashboard', 'common']);
    const titleId = useId();
    const isDesktop = useIsDesktop();
    const isCreateBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.groupCreate);
    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const inviteToken = useSelfUser()?.inviteToken ?? null;
    const invite = useFriendInvite(inviteToken ?? '');

    const onInviteFriend = (): Promise<void> => {
        if (!inviteToken) {
            return Promise.resolve();
        }

        return invite.isNativeShareSupported ? invite.onShare() : invite.onCopyLink();
    };

    const inviteFriendButton = (
        <Button
            variant="tertiary"
            size="sm"
            disabled={!inviteToken}
            onClick={() => void onInviteFriend()}
        >
            {t('onboarding.actions.inviteFriend')}
        </Button>
    );

    return (
        <section
            className={styles.root}
            aria-labelledby={titleId}
            data-testid="dashboard-onboarding"
        >
            <div className={styles.hero}>
                <EmptyDashboardScene className={styles.art} />
                <h1 id={titleId} className={styles.title}>
                    {t('onboarding.welcome.title')}
                </h1>
            </div>

            <GetStartedGuide
                progress={0}
                onCurrentStep={isCreateBlocked ? undefined : () => setIsCreateOpen(true)}
                footer={
                    isDesktop ? (
                        <>
                            <span className={styles.footerTile} aria-hidden="true">
                                <UserRoundIcon />
                            </span>
                            <span className={styles.footerText}>
                                {t('onboarding.explain.friendQuestion')}
                            </span>
                            {inviteFriendButton}
                        </>
                    ) : undefined
                }
            />

            <div className={styles.actions} data-onboarding-actions>
                <OnlineOnly action={ONLINE_ONLY_ACTIONS.groupCreate} isFullWidth={!isDesktop}>
                    <Button
                        variant="primary"
                        fullWidth={!isDesktop}
                        leadingIcon={<PlusIcon aria-hidden="true" />}
                        onClick={() => setIsCreateOpen(true)}
                    >
                        {t('common:buttons.createGroup')}
                    </Button>
                </OnlineOnly>
                <div className={styles.explain}>
                    <p className={styles.line}>{t('onboarding.explain.group')}</p>
                    {isDesktop ? null : (
                        <div className={styles.friendLine}>
                            <p className={styles.line}>{t('onboarding.explain.friend')}</p>
                            {inviteFriendButton}
                        </div>
                    )}
                </div>
            </div>

            <CreateUpdateGroupModal
                type="create"
                isOpened={isCreateOpen}
                onOpenChange={setIsCreateOpen}
            />
        </section>
    );
};

export { DashboardOnboarding };
