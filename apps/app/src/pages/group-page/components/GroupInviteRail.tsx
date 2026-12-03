import { useId, useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar } from '@radix-ui/themes';
import { CheckIcon, ChevronDownIcon, CopyIcon, QrCodeIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Group } from 'entities/groups';
import { useGroupInvite } from 'hooks/pwaHooks';

import { Button } from 'basics/buttons';
import { Card } from 'basics/card';
import { Field, FIELD_INPUT_CLASS, FieldBox } from 'basics/field';
import { List, ListRow } from 'basics/list';
import { OfflineQRCode } from 'components/OfflineQRCode';

import styles from './GroupInviteRail.module.css';

interface Props {
    group: Group;
}

/**
 * The desktop right rail of the waiting group (#1180 board o1180-Desktop b, from `lg`): an Invite
 * people card with the read-only invite link, the one primary Copy invite link (native share is
 * not on every desktop browser), Show QR code as a row that expands the QR in place, and the
 * trust line. M3: supporting pane card; iPadOS: inspector-style card.
 */
const GroupInviteRail = ({ group }: Props) => {
    const { t } = useTranslation(['group', 'dashboard']);
    const titleId = useId();
    const qrId = useId();
    const [isQrShown, setIsQrShown] = useState(false);
    const { inviteLink, isCopied, qr, onCopyLink } = useGroupInvite(group);

    return (
        <aside aria-labelledby={titleId}>
            <Card as="section" className={styles.card}>
                <h2 id={titleId} className={styles.title}>
                    {t('dashboard:getStarted.steps.invite.title')}
                </h2>
                <Field label={t('inviteSheet.linkLabel')}>
                    {control => (
                        <FieldBox isReadOnly>
                            <input
                                {...control}
                                className={FIELD_INPUT_CLASS}
                                type="text"
                                value={inviteLink}
                                readOnly
                            />
                        </FieldBox>
                    )}
                </Field>
                <Button
                    variant="primary"
                    fullWidth
                    leadingIcon={isCopied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
                    onClick={() => void onCopyLink()}
                >
                    {isCopied ? t('inviteSheet.copied') : t('inviteSheet.copyLink')}
                </Button>
                <List className={styles.list}>
                    <ListRow
                        as="button"
                        leading={
                            <Avatar
                                size="2"
                                radius="medium"
                                variant="soft"
                                color={PROP_COLOR.neutral}
                                fallback={<QrCodeIcon size={16} aria-hidden />}
                            />
                        }
                        title={isQrShown ? t('inviteSheet.hideQr') : t('inviteSheet.showQr')}
                        titleWeight="regular"
                        trailing={
                            <ChevronDownIcon
                                size={16}
                                aria-hidden
                                className={styles.chevron}
                                data-open={isQrShown}
                            />
                        }
                        aria-expanded={isQrShown}
                        aria-controls={qrId}
                        onClick={() => setIsQrShown(shown => !shown)}
                    />
                    <div id={qrId} className={styles.qr} hidden={!isQrShown}>
                        {isQrShown ? (
                            <>
                                <div role="img" aria-label={t('inviteSheet.qrAria')}>
                                    <OfflineQRCode url={inviteLink} size="medium" />
                                </div>
                                <span className={styles.caption}>{qr.caption}</span>
                            </>
                        ) : null}
                    </div>
                </List>
                <p className={styles.caption}>{t('inviteSheet.trust')}</p>
            </Card>
        </aside>
    );
};

export { GroupInviteRail };
