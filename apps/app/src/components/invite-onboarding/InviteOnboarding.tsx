import { PROP_COLOR } from '@chipin/tokens/theme';
import { Flex, Text } from '@radix-ui/themes';
import { UserPlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { UseInviteResult } from 'hooks/pwaHooks';

import { Button } from 'basics/buttons';
import { InviteActionRows } from 'components/invite';
import { OnboardingCard } from 'components/onboarding-card';

import InviteIllustrationAsset from 'assets/group-invite-empty-state.webp';

import styles from './InviteOnboarding.module.css';

interface Props {
    invite: UseInviteResult;
}

const InviteOnboarding = ({ invite }: Props) => {
    const { t } = useTranslation('group');

    const onInviteFriends = (): Promise<void> => {
        if (invite.isNativeShareSupported) {
            return invite.onShare();
        }

        return invite.onCopyLink();
    };

    return (
        <Flex direction="column" gap="3">
            <OnboardingCard
                surface="friends"
                art={
                    <img
                        className={styles.illustration}
                        src={InviteIllustrationAsset}
                        alt=""
                        aria-hidden="true"
                        decoding="async"
                    />
                }
                title={t('page.expenses.inviteTitle')}
                titleAs="h3"
                body={t('page.expenses.inviteDescription')}
                primaryAction={
                    <Button
                        variant="primary"
                        fullWidth
                        leadingIcon={<UserPlusIcon aria-hidden="true" />}
                        onClick={() => void onInviteFriends()}
                    >
                        {t('page.expenses.inviteAction')}
                    </Button>
                }
            />

            <Flex className={styles.shareDivider} width="100%" align="center" gap="3">
                <Text size="1" color={PROP_COLOR.neutral}>
                    {t('page.expenses.shareVia')}
                </Text>
            </Flex>

            {/* #1016: the card button is the share; the rows add only the link and the QR. */}
            <InviteActionRows invite={invite} hasShareAction />
        </Flex>
    );
};

export { InviteOnboarding };
