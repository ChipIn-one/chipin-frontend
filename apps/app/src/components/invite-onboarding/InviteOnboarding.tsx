import { useState } from 'react';
import InviteArt from '@chipin/tokens/assets/illustrations/illus-cast-invite.svg?react';
import { UserPlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { UseInviteResult } from 'hooks/pwaHooks';

import { Button } from 'basics/buttons';
import { InviteSheet } from 'components/invite';
import { OnboardingCard } from 'components/onboarding-card';

import styles from './InviteOnboarding.module.css';

interface Props {
    invite: UseInviteResult;
}

/**
 * The Friends first run (#1016, owner option A of #1036): only the OnboardingCard; its Invite
 * friends opens the InviteSheet "Invite a friend" (link + Copy, Share, QR in place).
 */
const InviteOnboarding = ({ invite }: Props) => {
    const { t } = useTranslation(['group', 'friends']);
    const [isInviteOpen, setIsInviteOpen] = useState(false);

    return (
        <>
            <OnboardingCard
                surface="friends"
                art={
                    <InviteArt
                        className={styles.illustration}
                        aria-hidden="true"
                        focusable="false"
                        data-testid="invite-onboarding-scene"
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
                        onClick={() => setIsInviteOpen(true)}
                    >
                        {t('page.expenses.inviteAction')}
                    </Button>
                }
            />

            <InviteSheet
                invite={invite}
                title={t('friends:invite.sheetTitle')}
                open={isInviteOpen}
                onOpenChange={setIsInviteOpen}
            />
        </>
    );
};

export { InviteOnboarding };
