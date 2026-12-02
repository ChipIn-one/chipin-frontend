import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar } from '@radix-ui/themes';
import { CheckIcon, Link2Icon, QrCodeIcon, Share2Icon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import type { UseInviteResult } from 'hooks/pwaHooks';

import { List, ListRow } from 'basics/list';

import { InviteQRModal } from './InviteQRModal';

interface Props {
    invite: UseInviteResult;
    /**
     * The screen already has the share action (the InviteOnboarding card button, #1016): only
     * Copy invite link and Show QR code, no second share row.
     */
    hasShareAction?: boolean;
}

/** The 40 neutral icon tile of an invite action row. */
const ActionTile = ({ icon }: { icon: NonNullable<ReactNode> }) => (
    <Avatar size="3" radius="medium" variant="soft" color={PROP_COLOR.neutral} fallback={icon} />
);

const InviteActionRows = ({ invite, hasShareAction = false }: Props) => {
    const { t } = useTranslation(['group', 'common']);
    const { inviteLink, isNativeShareSupported, isShareDone, isCopied, qr, onShare, onCopyLink } =
        invite;

    let primaryIcon = <Link2Icon size={16} />;
    let primaryLabel = isCopied ? t('common:copy.copied') : t('group:page.settings.copyLinkTitle');

    if (isNativeShareSupported) {
        primaryIcon = isShareDone ? <CheckIcon size={16} /> : <Share2Icon size={16} />;
        primaryLabel = isShareDone ? t('common:copy.shared') : t('common:buttons.invitePeople');
    }

    const onPrimaryInvite = (): Promise<void> => {
        if (isNativeShareSupported) {
            return onShare();
        }

        return onCopyLink();
    };

    const copyRow = (
        <ListRow
            as="button"
            leading={
                <ActionTile icon={isCopied ? <CheckIcon size={16} /> : <Link2Icon size={16} />} />
            }
            title={isCopied ? t('common:copy.copied') : t('group:page.settings.copyLinkTitle')}
            description={t('group:page.shareWarning')}
            onClick={() => void onCopyLink()}
        />
    );

    return (
        <List dividerInset="leading">
            {hasShareAction ? copyRow : null}
            {hasShareAction ? null : (
                <ListRow
                    as="button"
                    leading={<ActionTile icon={primaryIcon} />}
                    title={primaryLabel}
                    description={t('group:page.shareWarning')}
                    onClick={() => void onPrimaryInvite()}
                />
            )}

            {!hasShareAction && isNativeShareSupported ? copyRow : null}

            <InviteQRModal qrLink={inviteLink} content={qr}>
                <ListRow
                    as="button"
                    leading={<ActionTile icon={<QrCodeIcon size={16} />} />}
                    title={t('group:page.settings.showQRTitle')}
                    description={qr.subtitle}
                />
            </InviteQRModal>
        </List>
    );
};

export { InviteActionRows };
