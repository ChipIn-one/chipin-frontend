import { type ReactNode, useId, useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar, VisuallyHidden } from '@radix-ui/themes';
import {
    CheckIcon,
    ChevronDownIcon,
    ChevronRightIcon,
    CopyIcon,
    Link2Icon,
    MailIcon,
    QrCodeIcon,
    Share2Icon,
    ShieldCheckIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useIsMobile } from 'hooks/common';
import type { UseInviteResult } from 'hooks/pwaHooks';

import { Button } from 'basics/buttons';
import { Field, FIELD_INPUT_CLASS, FieldBox } from 'basics/field';
import { List, ListRow } from 'basics/list';
import { Sheet, StickyActionBar } from 'basics/overlays';
import { OfflineQRCode } from 'components/OfflineQRCode';

import styles from './InviteSheet.module.css';

interface InviteSheetProps {
    /** `useGroupInvite(group)` or `useFriendInvite(token)`: the link, Copy, Share and QR copy. */
    invite: UseInviteResult;
    /** "Invite to {group}" or "Invite a friend". */
    title: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /**
     * #1180 (Q1 A): the sheet a new group opens with. Set: "Skip for now" closes it; on a phone
     * Share invite link moves from its row to the bar's one primary.
     */
    onSkip?: () => void;
}

/** The 40 neutral icon tile of an invite row. */
const RowTile = ({ icon }: { icon: NonNullable<ReactNode> }) => (
    <Avatar size="3" radius="medium" variant="soft" color={PROP_COLOR.neutral} fallback={icon} />
);

/** `mailto:` with the share title as the subject and the share text plus the link as the body. */
// The invite URL enters this mailto only as the user's explicit share: it prefills their own mail
// client and sends no request, so AGENTS rule 13 (no tokens in app URLs or logs) is not affected.
const buildMailto = ({ inviteLink, shareContent }: UseInviteResult): string => {
    const body = [shareContent.text, inviteLink].filter(Boolean).join('\n\n');

    return `mailto:?subject=${encodeURIComponent(shareContent.title)}&body=${encodeURIComponent(body)}`;
};

/**
 * The one invite surface (#1036, DSH-025): every invite entry point (group and friend) opens it.
 * Below `sm` a Sheet (content height): the read-only Invite link Field with Copy (sm secondary)
 * inside its box (#1289, o1180 board d), then one grouped List with Share (the system share sheet,
 * else Copy; not in the Create sheet, whose bar has it) and Show QR code, which expands the QR in
 * place; the trust line with its shield under it. From `sm` a 480 Dialog without a footer: the
 * read-only link Field with Copy as the one primary and the trust line with its shield as its hint,
 * Share via email (`mailto:`) and the QR inline. Group invite links do not expire, so the trust
 * line has no date (#1289 Q2).
 *
 * Copy -> Copied (check) for 2 s with one toast from the invite hook. The toast region sits
 * outside the modal, which Radix hides from assistive tech while the sheet is open, so the sheet's
 * own polite status line is the one announcement of "Copied" (or, after a failed copy, of the
 * copy error toast's text). Nothing takes the focus on open:
 * the overlay leaves it on its Close control, never on a read-only link field (AGENTS.md 22).
 *
 * Native mapping: Sheet = M3 modal bottom sheet / iOS sheet (medium detent) /
 * Flutter showModalBottomSheet; Dialog = M3 basic dialog / iOS form sheet / Flutter showDialog;
 * Share = Android Sharesheet (`navigator.share`) / UIActivityViewController / share_plus.
 */
const InviteSheet = ({ invite, title, open, onOpenChange, onSkip }: InviteSheetProps) => {
    const { t } = useTranslation('group');
    const isPhone = useIsMobile();
    const qrId = useId();
    const [isQrShown, setIsQrShown] = useState(false);
    const {
        inviteLink,
        isCopied,
        copyError,
        isNativeShareSupported,
        qr,
        onShare,
        onCopyLink,
        onEmailShare,
    } = invite;

    const copyLabel = isCopied ? t('inviteSheet.copied') : t('inviteSheet.copy');
    const copyIcon = isCopied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />;
    const qrCode = (
        <div className={styles.qrCode} role="img" aria-label={t('inviteSheet.qrAria')}>
            <OfflineQRCode url={inviteLink} size="medium" />
        </div>
    );

    // #1289: the shield before the trust line, as on the sign-in trust line.
    const trustLine = (
        <span className={styles.trust}>
            <ShieldCheckIcon className={styles.trustIcon} aria-hidden />
            <span>{t('inviteSheet.trust')}</span>
        </span>
    );

    const onShareRow = (): Promise<void> => (isNativeShareSupported ? onShare() : onCopyLink());

    const onSheetOpenChange = (next: boolean) => {
        if (!next) {
            setIsQrShown(false);
        }
        onOpenChange(next);
    };

    const isSkippable = onSkip !== undefined;
    const skipButton = isSkippable ? (
        <Button variant="tertiary" onClick={onSkip}>
            {t('inviteSheet.skip')}
        </Button>
    ) : null;

    return (
        <Sheet
            title={title}
            size="form"
            open={open}
            onOpenChange={onSheetOpenChange}
            footer={
                isPhone && isSkippable ? (
                    <StickyActionBar
                        primary={
                            <Button
                                variant="primary"
                                leadingIcon={<Share2Icon aria-hidden />}
                                onClick={() => void onShareRow()}
                            >
                                {t('inviteSheet.shareLink')}
                            </Button>
                        }
                        tertiary={skipButton}
                    />
                ) : undefined
            }
        >
            {isPhone ? (
                <div className={styles.phone}>
                    <Field label={t('inviteSheet.linkLabel')}>
                        {control => (
                            <FieldBox isReadOnly className={styles.phoneLinkBox}>
                                <input
                                    {...control}
                                    className={FIELD_INPUT_CLASS}
                                    type="text"
                                    value={inviteLink}
                                    readOnly
                                />
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    leadingIcon={copyIcon}
                                    onClick={() => void onCopyLink()}
                                >
                                    {copyLabel}
                                </Button>
                            </FieldBox>
                        )}
                    </Field>
                    <List dividerInset="leading" className={styles.list}>
                        {isSkippable ? null : (
                            <ListRow
                                as="button"
                                leading={<RowTile icon={<Share2Icon size={20} />} />}
                                title={t('inviteSheet.share')}
                                titleWeight="regular"
                                trailing={<ChevronRightIcon size={16} aria-hidden />}
                                onClick={() => void onShareRow()}
                            />
                        )}
                        <ListRow
                            as="button"
                            leading={<RowTile icon={<QrCodeIcon size={20} />} />}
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
                        <div id={qrId} className={styles.qrRow} hidden={!isQrShown}>
                            {isQrShown ? (
                                <>
                                    {qrCode}
                                    <span className={styles.caption}>{qr.caption}</span>
                                </>
                            ) : null}
                        </div>
                    </List>
                    <p className={styles.trustRow}>{trustLine}</p>
                </div>
            ) : (
                <div className={styles.dialog}>
                    <Field label={t('inviteSheet.linkLabel')} hint={trustLine}>
                        {control => (
                            <div className={styles.inline}>
                                <FieldBox isReadOnly className={styles.linkBox}>
                                    <Link2Icon className={styles.fieldIcon} aria-hidden />
                                    <input
                                        {...control}
                                        className={FIELD_INPUT_CLASS}
                                        type="text"
                                        value={inviteLink}
                                        readOnly
                                    />
                                </FieldBox>
                                <Button
                                    variant="primary"
                                    leadingIcon={copyIcon}
                                    onClick={() => void onCopyLink()}
                                >
                                    {copyLabel}
                                </Button>
                            </div>
                        )}
                    </Field>
                    <List dividerInset="leading">
                        <ListRow
                            as="a"
                            href={buildMailto(invite)}
                            // #1213: marks the link shared; the default navigation opens the mail client.
                            onClick={onEmailShare}
                            leading={<RowTile icon={<MailIcon size={20} />} />}
                            title={t('inviteSheet.email')}
                            titleWeight="regular"
                            trailing={<ChevronRightIcon size={16} aria-hidden />}
                        />
                    </List>
                    <div className={styles.qrBlock}>
                        <span className={styles.qrLabel}>{t('inviteSheet.qrLabel')}</span>
                        {qrCode}
                        <span className={styles.caption}>{qr.caption}</span>
                    </div>
                    {skipButton ? <div className={styles.skip}>{skipButton}</div> : null}
                </div>
            )}
            <VisuallyHidden>
                <span role="status">{copyError ?? (isCopied ? t('inviteSheet.copied') : '')}</span>
            </VisuallyHidden>
        </Sheet>
    );
};

export { InviteSheet, type InviteSheetProps };
