import InviteArt from '@chipin/tokens/assets/illustrations/illus-cast-invite.svg?react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Card, Flex, Heading, Text } from '@radix-ui/themes';
import { UserPlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { UseInviteResult } from 'hooks/pwaHooks';

import { Button } from 'basics/buttons';
import { InviteActionRows } from 'components/invite';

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
            <Card className={styles.root} size="3">
                <Flex direction="column" align="center" gap="3">
                    {/* The #763 "Huddle cast, empty group" art (#1059), inline so its `--cp-*`
                        roles switch with the theme. Decorative: the title carries the meaning. */}
                    <InviteArt
                        className={styles.illustration}
                        aria-hidden="true"
                        focusable="false"
                        data-testid="invite-onboarding-scene"
                    />

                    <Flex direction="column" align="center" gap="1">
                        <Heading as="h3" size="5" align="center">
                            {t('page.expenses.inviteTitle')}
                        </Heading>
                        <Text size="2" color={PROP_COLOR.neutral} align="center">
                            {t('page.expenses.inviteDescription')}
                        </Text>
                    </Flex>

                    <Button
                        variant="primary"
                        fullWidth
                        leadingIcon={<UserPlusIcon aria-hidden="true" />}
                        onClick={() => void onInviteFriends()}
                    >
                        {t('page.expenses.inviteAction')}
                    </Button>
                </Flex>
            </Card>

            <Flex className={styles.shareDivider} width="100%" align="center" gap="3">
                <Text size="1" color={PROP_COLOR.neutral}>
                    {t('page.expenses.shareVia')}
                </Text>
            </Flex>

            <InviteActionRows invite={invite} />
        </Flex>
    );
};

export { InviteOnboarding };
