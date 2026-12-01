import { PROP_COLOR } from '@chipin/tokens/theme';
import { Flex, Heading, Text } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { useFriendInvite } from 'hooks/pwaHooks';
import { useSelfUser } from 'hooks/useSelfUser';

import { Button } from 'basics/buttons';
import { CreateUpdateGroupModal } from 'components/modals/create-update-group-modal';
import { OnlineOnly } from 'components/online-only';

import { EmptyDashboardScene } from './EmptyDashboardScene';

import styles from './DashboardOnboarding.module.css';

/**
 * The empty dashboard welcome (DSH-008, DSH-018; board 2 a of #1069): the #763 empty-dashboard
 * scene, the title, the description and the English tagline, then the primary Create group and
 * the tertiary Invite a friend. M3: empty state + filled button; iOS: ContentUnavailableView style.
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
        <Flex
            direction="column"
            align="center"
            gap="5"
            width="100%"
            className={styles.root}
            data-testid="dashboard-onboarding"
        >
            <EmptyDashboardScene className={styles.scene} />

            <Flex direction="column" align="center" gap="2">
                <Heading as="h1" size="6" align="center">
                    {t('onboarding.welcome.title')}
                </Heading>
                <Text as="p" size="3" color={PROP_COLOR.neutral} align="center">
                    {t('onboarding.welcome.description')}
                </Text>
                {/* Owner decision 7A: the tagline stays English in every language (AUTH-079). */}
                <Text as="p" lang="en" align="center" className={styles.tagline}>
                    {t('auth:tagline')}
                </Text>
            </Flex>

            <Flex direction="column" align="stretch" gap="3" width="100%">
                <CreateUpdateGroupModal type="create">
                    <OnlineOnly action={ONLINE_ONLY_ACTIONS.groupCreate} isFullWidth>
                        <Button className={styles.actionButton} variant="primary" fullWidth>
                            {t('common:buttons.createGroup')}
                        </Button>
                    </OnlineOnly>
                </CreateUpdateGroupModal>
                <Button
                    className={styles.actionButton}
                    variant="tertiary"
                    fullWidth
                    disabled={!inviteToken}
                    onClick={() => void onInviteFriend()}
                >
                    {t('onboarding.actions.inviteFriend')}
                </Button>
            </Flex>
        </Flex>
    );
};

export { DashboardOnboarding };
