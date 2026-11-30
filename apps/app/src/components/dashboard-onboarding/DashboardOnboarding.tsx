import { PROP_COLOR } from '@chipin/tokens/theme';
import { Card, Flex, Heading, Text } from '@radix-ui/themes';
import { UserPlusIcon, UsersRoundIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { useFriendInvite } from 'hooks/pwaHooks';
import { useSelfUser } from 'hooks/useSelfUser';

import { Button } from 'basics/buttons';
import { Image } from 'basics/Image';
import { CreateUpdateGroupModal } from 'components/modals/create-update-group-modal';
import { OnlineOnly } from 'components/online-only';

import DashboardOnboardingIllustration from 'assets/dashboard-onboarding.webp';

import styles from './DashboardOnboarding.module.css';

const DashboardOnboarding = () => {
    const { t } = useTranslation(['dashboard', 'common']);
    const inviteToken = useSelfUser()?.inviteToken ?? null;
    const invite = useFriendInvite(inviteToken ?? '');

    const onInviteFriend = (): Promise<void> => {
        if (!inviteToken) {
            return Promise.resolve();
        }

        return invite.isNativeShareSupported ? invite.onShare() : invite.onCopyLink();
    };

    return (
        <Card size={{ initial: '2', md: '3' }} data-testid="dashboard-onboarding-card">
            <Flex
                direction={{ initial: 'column', md: 'row' }}
                align={{ initial: 'center', md: 'start' }}
                justify="center"
                gap={{ initial: '5', md: '6' }}
                width="100%"
            >
                <Flex
                    width={{ initial: '100%', md: '16rem' }}
                    maxWidth="22rem"
                    flexShrink="1"
                    minWidth="0"
                >
                    <Image
                        src={DashboardOnboardingIllustration}
                        width="100%"
                        alt=""
                        aria-hidden="true"
                        decoding="async"
                        data-testid="onboarding-illustration"
                    />
                </Flex>

                <Flex
                    direction="column"
                    align={{ initial: 'center', md: 'start' }}
                    gap="4"
                    width="100%"
                    maxWidth="24rem"
                    minWidth="0"
                    flexShrink="1"
                >
                    <Flex direction="column" gap="2">
                        <Heading
                            as="h1"
                            size={{ initial: '6', sm: '7' }}
                            align={{ initial: 'center', md: 'left' }}
                        >
                            {t('onboarding.welcome.title')}
                        </Heading>
                        <Text
                            as="p"
                            size={{ initial: '2', sm: '3' }}
                            color={PROP_COLOR.neutral}
                            align={{ initial: 'center', md: 'left' }}
                        >
                            {t('onboarding.welcome.description')}
                        </Text>
                    </Flex>

                    <Flex
                        direction={{ initial: 'column', sm: 'row' }}
                        align={{ initial: 'stretch', sm: 'center' }}
                        gap="3"
                        width={{ initial: '100%', sm: 'auto' }}
                    >
                        <CreateUpdateGroupModal type="create">
                            <OnlineOnly action={ONLINE_ONLY_ACTIONS.groupCreate}>
                                <Button
                                    className={styles.actionButton}
                                    variant="primary"
                                    leadingIcon={<UsersRoundIcon aria-hidden="true" />}
                                >
                                    {t('common:buttons.createGroup')}
                                </Button>
                            </OnlineOnly>
                        </CreateUpdateGroupModal>
                        <Button
                            className={styles.actionButton}
                            variant="secondary"
                            leadingIcon={<UserPlusIcon aria-hidden="true" />}
                            disabled={!inviteToken}
                            onClick={() => void onInviteFriend()}
                        >
                            {t('onboarding.actions.inviteFriend')}
                        </Button>
                    </Flex>
                </Flex>
            </Flex>
        </Card>
    );
};

export { DashboardOnboarding };
