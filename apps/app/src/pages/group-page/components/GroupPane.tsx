import { type ReactNode, useId, useState } from 'react';
import { CheckIcon, CopyIcon, QrCodeIcon, Share2Icon, UserPlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Group } from 'entities/groups';
import { useGroupInvite } from 'hooks/pwaHooks';
import { useSelfUser } from 'hooks/useSelfUser';
import { selectGroupSettlementOptions } from 'store/groupsSelectors';

import { BalanceSummaryCard } from 'basics/balance-summary-card';
import { Button, IconButton } from 'basics/buttons';
import { List, ListRowSkeleton } from 'basics/list';
import { MemberRow } from 'components/list-rows';
import { OfflineQRCode } from 'components/OfflineQRCode';

import { GroupBalancesTab } from './GroupBalancesTab';
import { GroupMemberMenu } from './GroupMemberMenu';
import { GroupSummary } from './GroupSummary';

import styles from './GroupPane.module.css';

/** Placeholder rows of the balances list while the group loads. */
const SKELETON_ROWS = ['first', 'second', 'third'];

interface PaneCardProps {
    title: string;
    children: ReactNode;
    /** The card's footer row (a tertiary action), under a divider. */
    footer?: ReactNode;
}

/** One titled card of the pane: the heading, then the rows or the body on the card surface. */
const PaneCard = ({ title, children, footer }: PaneCardProps) => {
    const titleId = useId();

    return (
        <section aria-labelledby={titleId} className={styles.card}>
            <div className={styles.head}>
                <h2 id={titleId} className={styles.title}>
                    {title}
                </h2>
            </div>
            {children}
            {footer ? <div className={styles.foot}>{footer}</div> : null}
        </section>
    );
};

/**
 * GRP-064, the Invite card: who the link is for, Copy link, Share (where the browser has a share
 * sheet) and Show QR code, which shows the code in place (no dialog).
 */
const GroupPaneInvite = ({ group }: { group: Group }) => {
    const { t } = useTranslation('group');
    const qrId = useId();
    const [isQrShown, setIsQrShown] = useState(false);
    const { inviteLink, isNativeShareSupported, isCopied, qr, onCopyLink, onShare } =
        useGroupInvite(group);

    return (
        <PaneCard title={t('inviteSheet.title', { groupName: group.name })}>
            <div className={styles.body}>
                <p className={styles.text}>{t('page.pane.inviteText')}</p>
                <div className={styles.actions}>
                    <Button
                        variant="secondary"
                        size="sm"
                        leadingIcon={isCopied ? <CheckIcon /> : <CopyIcon />}
                        onClick={() => void onCopyLink()}
                    >
                        {isCopied ? t('inviteSheet.copied') : t('page.pane.copyLink')}
                    </Button>
                    {isNativeShareSupported ? (
                        <Button
                            variant="secondary"
                            size="sm"
                            leadingIcon={<Share2Icon />}
                            onClick={() => void onShare()}
                        >
                            {t('inviteSheet.share')}
                        </Button>
                    ) : null}
                    <IconButton
                        variant="neutral-soft"
                        size="sm"
                        aria-label={isQrShown ? t('inviteSheet.hideQr') : t('inviteSheet.showQr')}
                        aria-expanded={isQrShown}
                        aria-controls={qrId}
                        onClick={() => setIsQrShown(shown => !shown)}
                    >
                        <QrCodeIcon />
                    </IconButton>
                </div>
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
            </div>
        </PaneCard>
    );
};

interface Props {
    /** Absent on the first read of an unlisted group: the placeholders only. */
    group?: Group;
    isLoading: boolean;
    /** Opens the page's Add people sheet (GRP-063). */
    onAddPeople?: () => void;
    /** The group is an expense target (EXP-060): a member's menu has Add expense. */
    canAddExpense?: boolean;
}

/**
 * GRP-064, the group page's supporting pane from `lg` (#1235): the viewer's balance in the group
 * ("Your balance", the hero without the owed/owing split), the per-person Balances (the same
 * component and data as the Balances tab below `lg`, the balance as the row's trailing, with no
 * Owner badge and no per-row Settle up), Members with Add people (friends already in ChipIn) and a More on each
 * other member's row (GroupMemberMenu), and the Invite card (a link or QR for people not in
 * ChipIn yet). While the group loads: the balance placeholder and
 * placeholder rows. The page wraps it in the pane landmark (SupportingPaneLayout).
 */
const GroupPane = ({ group, isLoading, onAddPeople, canAddExpense = false }: Props) => {
    const { t } = useTranslation('group');
    const selfId = useSelfUser()?.id;
    const isPlaceholder = !group || isLoading;
    // The members the viewer has a debt with (either way): their menu has Settle up.
    const debtMemberIds = new Set<string>();

    if (group && selfId) {
        const { youOwe, owedToYou } = selectGroupSettlementOptions(group, selfId);

        for (const option of [...youOwe, ...owedToYou]) {
            debtMemberIds.add(option.user.id);
        }
    }
    // The same owner check as the Settings tab's kick.
    const isViewerOwner = Boolean(group && selfId && group.creator.id === selfId);

    return (
        <>
            {group ? (
                <GroupSummary group={group} isLoading={isLoading} variant="pane" />
            ) : (
                <BalanceSummaryCard isLoading />
            )}
            <PaneCard title={t('page.tabs.balances')}>
                {isPlaceholder ? (
                    <List dividerInset="leading" className={styles.list} aria-busy>
                        {SKELETON_ROWS.map(row => (
                            <ListRowSkeleton key={row} />
                        ))}
                    </List>
                ) : (
                    <GroupBalancesTab group={group} variant="pane" listClassName={styles.list} />
                )}
            </PaneCard>
            {group ? (
                <>
                    <PaneCard
                        title={t('page.tabs.members')}
                        footer={
                            <Button
                                variant="tertiary"
                                size="sm"
                                leadingIcon={<UserPlusIcon />}
                                onClick={onAddPeople}
                            >
                                {t('addPeople.row')}
                            </Button>
                        }
                    >
                        <List dividerInset="leading" className={styles.list}>
                            {group.members.map(member => {
                                const isCurrentUser = member.user.id === selfId;

                                return (
                                    <MemberRow
                                        key={member.user.id}
                                        user={member.user}
                                        isOwner={member.user.id === group.creator.id}
                                        isCurrentUser={isCurrentUser}
                                        trailing={
                                            isCurrentUser || !selfId ? undefined : (
                                                <GroupMemberMenu
                                                    group={group}
                                                    member={member.user}
                                                    hasDebt={debtMemberIds.has(member.user.id)}
                                                    canAddExpense={canAddExpense}
                                                    canRemove={isViewerOwner}
                                                />
                                            )
                                        }
                                    />
                                );
                            })}
                        </List>
                    </PaneCard>
                    <GroupPaneInvite group={group} />
                </>
            ) : null}
        </>
    );
};

export { GroupPane };
