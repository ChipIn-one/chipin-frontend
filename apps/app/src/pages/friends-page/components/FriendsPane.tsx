import { type CSSProperties, type ReactNode, useId, useState } from 'react';
import { CheckIcon, CopyIcon, QrCodeIcon, Share2Icon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { type FriendCurrencyGroup, getFriendsCurrencyTotals } from 'entities/users';
import { useFriendInvite } from 'hooks/pwaHooks';
import { useSelfUser } from 'hooks/useSelfUser';
import { isZero } from 'shared/money';

import { Button, IconButton } from 'basics/buttons';
import { Amount } from 'basics/numbers';
import { OfflineQRCode } from 'components/OfflineQRCode';

import { FriendsCurrencyFilter } from './FriendsCurrencyFilter';

import styles from './FriendsPane.module.css';

/** The owing share of the split bar, 0 to 100, as a local custom property (`.bar` reads it). */
type ShareStyle = CSSProperties & Record<'--_owe-share', number>;

interface PaneCardProps {
    title: string;
    children: ReactNode;
}

/** One titled card of the pane (as GroupPane's): the heading, then the body on the card surface. */
const PaneCard = ({ title, children }: PaneCardProps) => {
    const titleId = useId();

    return (
        <section aria-labelledby={titleId} className={styles.card}>
            <div className={styles.head}>
                <h2 id={titleId} className={styles.title}>
                    {title}
                </h2>
            </div>
            {children}
        </section>
    );
};

/**
 * USR-014, Invite a friend: the personal invite link's Copy link, Share (where the browser has a
 * share sheet) and Show QR code, which shows the code in place: the actions of the invite sheet
 * (DSH-025) inline. Disabled until the invite token is known.
 */
const FriendsPaneInvite = () => {
    const { t } = useTranslation(['friends', 'group']);
    const qrId = useId();
    const [isQrShown, setIsQrShown] = useState(false);
    const inviteToken = useSelfUser()?.inviteToken;
    const { inviteLink, isNativeShareSupported, isCopied, qr, onCopyLink, onShare } =
        useFriendInvite(inviteToken ?? '');
    const isDisabled = !inviteToken;

    return (
        <PaneCard title={t('friends:invite.sheetTitle')}>
            <div className={styles.body}>
                <p className={styles.text}>{t('friends:desktop.invite.text')}</p>
                <div className={styles.actions}>
                    <Button
                        variant="secondary"
                        size="sm"
                        leadingIcon={isCopied ? <CheckIcon /> : <CopyIcon />}
                        disabled={isDisabled}
                        onClick={() => void onCopyLink()}
                    >
                        {isCopied ? t('group:inviteSheet.copied') : t('group:page.pane.copyLink')}
                    </Button>
                    {isNativeShareSupported ? (
                        <Button
                            variant="secondary"
                            size="sm"
                            leadingIcon={<Share2Icon />}
                            disabled={isDisabled}
                            onClick={() => void onShare()}
                        >
                            {t('group:inviteSheet.share')}
                        </Button>
                    ) : null}
                    <IconButton
                        variant="neutral-soft"
                        size="sm"
                        aria-label={
                            isQrShown
                                ? t('group:inviteSheet.hideQr')
                                : t('group:inviteSheet.showQr')
                        }
                        aria-expanded={isQrShown}
                        aria-controls={qrId}
                        disabled={isDisabled}
                        onClick={() => setIsQrShown(shown => !shown)}
                    >
                        <QrCodeIcon />
                    </IconButton>
                </div>
                <div id={qrId} className={styles.qr} hidden={!isQrShown || isDisabled}>
                    {isQrShown && !isDisabled ? (
                        <>
                            <div role="img" aria-label={t('group:inviteSheet.qrAria')}>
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

interface TotalsProps {
    currencies: string[];
    currencyGroups: readonly FriendCurrencyGroup[];
    filterKey: string;
    onFilterChange: (key: string) => void;
}

/**
 * USR-014, Totals by currency (board variant B, owner 2026-12-08): the currency chips filter the
 * list; then one row per currency of the rows shown: its code, an 8 px bar splitting what the
 * viewer owes against what is owed to them, and the two sums at its ends. Never converted.
 */
const FriendsPaneTotals = ({
    currencies,
    currencyGroups,
    filterKey,
    onFilterChange,
}: TotalsProps) => {
    const { t } = useTranslation('friends');
    const totals = getFriendsCurrencyTotals(currencyGroups);

    return (
        <PaneCard title={t('desktop.totals.title')}>
            <div className={styles.chips}>
                <FriendsCurrencyFilter
                    currencies={currencies}
                    filterKey={filterKey}
                    onFilterChange={onFilterChange}
                />
            </div>
            {totals.length > 0 ? (
                <ul className={styles.totals}>
                    {totals.map(({ currency, owe, owed, owePercent }) => {
                        const barStyle: ShareStyle = { '--_owe-share': owePercent };

                        return (
                            <li key={currency} className={styles.total}>
                                <span className={styles.code}>{currency}</span>
                                <div className={styles.split}>
                                    <div className={styles.bar} aria-hidden="true" style={barStyle}>
                                        {isZero(owe) ? null : <i className={styles.owe} />}
                                        {isZero(owed) ? null : <i className={styles.owed} />}
                                    </div>
                                    <div className={styles.ends}>
                                        {isZero(owe) ? (
                                            <span className={styles.none}>
                                                {t('desktop.totals.nothingYouOwe')}
                                            </span>
                                        ) : (
                                            <span className={styles.oweText}>
                                                <b className={styles.sum}>
                                                    <Amount money={owe} />
                                                </b>{' '}
                                                {t('desktop.totals.youOwe')}
                                            </span>
                                        )}
                                        {isZero(owed) ? (
                                            <span className={styles.none}>
                                                {t('desktop.totals.nothingOwedToYou')}
                                            </span>
                                        ) : (
                                            <span className={styles.owedText}>
                                                <b className={styles.sum}>
                                                    <Amount money={owed} />
                                                </b>{' '}
                                                {t('desktop.totals.owedToYou')}
                                            </span>
                                        )}
                                    </div>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            ) : (
                <p className={styles.none}>{t('desktop.totals.noneFound')}</p>
            )}
        </PaneCard>
    );
};

interface Props {
    currencies: string[];
    currencyGroups: readonly FriendCurrencyGroup[];
    filterKey: string;
    onFilterChange: (key: string) => void;
    /** The list is still loading: the totals wait for it. */
    isLoading: boolean;
    /**
     * Any friend has a non-zero balance, before the search and the filter: the card stays while
     * a search finds only settled friends (its chips and rows follow the rows shown).
     */
    hasBalances: boolean;
}

/**
 * USR-014, the Friends supporting pane from `lg` (#1235, board d1235 Friends 1440): Invite a
 * friend, then Totals by currency while any friend has a balance (or a currency filter is on).
 * The page wraps it in the pane landmark (SupportingPaneLayout).
 */
const FriendsPane = ({
    currencies,
    currencyGroups,
    filterKey,
    onFilterChange,
    isLoading,
    hasBalances,
}: Props) => {
    const hasTotals = !isLoading && (hasBalances || filterKey !== 'all');

    return (
        <>
            <FriendsPaneInvite />
            {hasTotals ? (
                <FriendsPaneTotals
                    currencies={currencies}
                    currencyGroups={currencyGroups}
                    filterKey={filterKey}
                    onFilterChange={onFilterChange}
                />
            ) : null}
        </>
    );
};

export { FriendsPane };
