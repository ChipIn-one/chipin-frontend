import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { useFriendInvite } from 'hooks/pwaHooks';
import { useSelfUser } from 'hooks/useSelfUser';

import { Button } from 'basics/buttons';
import { CreateUpdateGroupModal } from 'components/modals/create-update-group-modal';
import { OnboardingCard } from 'components/onboarding-card';
import { OnlineOnly } from 'components/online-only';

import { EmptyDashboardScene } from './EmptyDashboardScene';

/**
 * The empty dashboard welcome (DSH-008, DSH-018; board 2 a of #1069): the #763 empty-dashboard
 * scene, the title, the description and the English tagline, then the primary Create group and
 * the tertiary Invite a friend, on OnboardingCard `surface="dashboard"` (#1016). M3: empty state + filled button; iOS: ContentUnavailableView style.
 */
const DashboardOnboarding = () => {
    const { t } = useTranslation(['dashboard', 'common', 'auth']);
    const inviteToken = useSelfUser()?.inviteToken ?? null;
    const invite = useFriendInvite(inviteToken ?? '');

    const onInviteFriend = (): Promise<void> => {
        if (!inviteToken) {
            return Promise.resolve();
        }

        return invite.isNativeShareSupported ? invite.onShare() : invite.onCopyLink();
    };

    return (
        <OnboardingCard
            surface="dashboard"
            art={<EmptyDashboardScene />}
            title={t('onboarding.welcome.title')}
            titleAs="h1"
            body={t('onboarding.welcome.description')}
            // Owner decision 7A: the tagline stays English in every language (AUTH-079).
            tagline={t('auth:tagline')}
            primaryAction={
                <CreateUpdateGroupModal type="create">
                    <OnlineOnly action={ONLINE_ONLY_ACTIONS.groupCreate} isFullWidth>
                        <Button variant="primary" fullWidth>
                            {t('common:buttons.createGroup')}
                        </Button>
                    </OnlineOnly>
                </CreateUpdateGroupModal>
            }
            secondaryAction={
                <Button
                    variant="tertiary"
                    fullWidth
                    disabled={!inviteToken}
                    onClick={() => void onInviteFriend()}
                >
                    {t('onboarding.actions.inviteFriend')}
                </Button>
            }
            data-testid="dashboard-onboarding"
        />
    );
};

export { DashboardOnboarding };
