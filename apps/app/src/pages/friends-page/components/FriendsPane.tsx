import { type CSSProperties, type ReactNode, useId, useMemo, useState } from 'react';
import {
    CheckIcon,
    ChevronDownIcon,
    ChevronUpIcon,
    CopyIcon,
    QrCodeIcon,
    Share2Icon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
    type FriendCurrencyGroup,
    type FriendCurrencyTotal,
    getFriendsCurrencyTotals,
    getOweShare,
    type KnownUser,
} from 'entities/users';
import { getBalanceDirection } from 'helpers/currencies';
import { cx } from 'helpers/cx';
import { useFriendInvite } from 'hooks/pwaHooks';
import { useSelfUser } from 'hooks/useSelfUser';
import { compare, isZero, type Money } from 'shared/money';

import { Button, IconButton } from 'basics/buttons';
import { Amount } from 'basics/numbers';
import { summarizeDashboard } from 'components/dashboard-summary';
import { OfflineQRCode } from 'components/OfflineQRCode';

import { useFriendsConversion } from './useFriendsConversion';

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
                            <div
                                role="img"
                                aria-label={t('group:inviteSheet.qrAria')}
                                className={styles.qrCode}
                            >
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

interface SumEndsProps {
    owe: Money;
    owed: Money;
    /** The `~` of each side (DSH-028): a rate contributed to it. */
    isOweApprox?: boolean;
    isOwedApprox?: boolean;
    /** `summary`: compact (the converted Totals); `default`: exact (By currency). */
    type?: 'default' | 'summary';
}

/** The two sums of a split: what the viewer owes at the start, what is owed to them at the end. */
const SumEnds = ({ owe, owed, isOweApprox, isOwedApprox, type = 'default' }: SumEndsProps) => {
    const { t } = useTranslation('friends');

    return (
        <div className={styles.ends}>
            {isZero(owe) ? (
                <span className={styles.none}>{t('desktop.totals.nothingYouOwe')}</span>
            ) : (
                <span className={styles.oweText}>
                    <b className={styles.sum}>
                        <Amount
                            money={owe}
                            tokenCode={owe.currency}
                            customPrefix={isOweApprox ? '~' : undefined}
                            type={type}
                        />
                    </b>{' '}
                    {t('desktop.totals.youOwe')}
                </span>
            )}
            {isZero(owed) ? (
                <span className={styles.none}>{t('desktop.totals.nothingOwedToYou')}</span>
            ) : (
                <span className={styles.owedText}>
                    <b className={styles.sum}>
                        <Amount
                            money={owed}
                            tokenCode={owed.currency}
                            customPrefix={isOwedApprox ? '~' : undefined}
                            type={type}
                        />
                    </b>{' '}
                    {t('desktop.totals.owedToYou')}
                </span>
            )}
        </div>
    );
};

/**
 * DSH-001 for an `N/A` net: the direction of the one currency's sum when only one currency has
 * a balance (it is unambiguous then), else `null`.
 */
const singleCurrencyDirection = (totals: readonly FriendCurrencyTotal[]): 'owed' | 'owe' | null => {
    const [only] = totals;

    const order = totals.length === 1 && only ? compare(only.owed, only.owe) : 0;

    return order > 0 ? 'owed' : order < 0 ? 'owe' : null;
};

interface TotalsProps {
    balanceFriends: readonly KnownUser[];
    currencyGroups: readonly FriendCurrencyGroup[];
}

/**
 * USR-014, Totals (board d1235 Friends, owner 2026-12-10) over the friends shown (the search
 * applies): the net in the default currency (compact, `~` when converted, `N/A` when a rate is
 * missing) with its caption, then the bar split between the converted sums the viewer owes and is
 * owed, those sums at its ends, and `By currency` (collapsed) with the exact sums per currency,
 * never converted. The conversion is the Dashboard summary's (`summarizeDashboard`, DSH-028).
 * With a rate missing or a friend's balance unreadable the net is `N/A`, there is no bar and the
 * per-currency sums are shown open.
 */
const FriendsPaneTotals = ({ balanceFriends, currencyGroups }: TotalsProps) => {
    const { t } = useTranslation(['friends', 'dashboard']);
    const byCurrencyId = useId();
    const [isByCurrencyOpen, setIsByCurrencyOpen] = useState(false);
    const { defaultCurrency, currencyRates } = useFriendsConversion();
    const balances = useMemo(
        () =>
            balanceFriends.flatMap(friend =>
                friend.balances.map(balance => balance.net).filter(net => !isZero(net)),
            ),
        [balanceFriends],
    );
    const summary = useMemo(
        () => summarizeDashboard(balances, currencyRates, defaultCurrency),
        [balances, currencyRates, defaultCurrency],
    );
    const totals = getFriendsCurrencyTotals(currencyGroups).filter(
        ({ owe, owed }) => !isZero(owe) || !isZero(owed),
    );

    // An unreadable balance makes the net unknown as a missing rate does (DSH-001: no partial
    // totals), and its direction too; it still counts as a balance.
    const hasUnreadable = balanceFriends.some(friend => friend.hasUnreadableBalance);

    if (balances.length === 0 && !hasUnreadable) {
        return (
            <PaneCard title={t('friends:desktop.totals.title')}>
                <div className={styles.body}>
                    <p className={styles.none}>{t('friends:desktop.totals.noneFound')}</p>
                </div>
            </PaneCard>
        );
    }

    const isUnavailable = hasUnreadable || summary.hasUnconverted;
    const net = summary.netTotalInBase;
    const netDirection = getBalanceDirection(net);
    const direction = hasUnreadable
        ? null
        : isUnavailable
          ? singleCurrencyDirection(totals)
          : netDirection === 'settled'
            ? null
            : netDirection;
    let caption: string | null = null;

    if (direction !== null) {
        caption = t(
            direction === 'owed'
                ? 'friends:desktop.totals.owedInTotal'
                : 'friends:desktop.totals.oweInTotal',
        );
    } else if (!isUnavailable) {
        caption = t('friends:desktop.totals.cancelOut');
    }
    const barStyle: ShareStyle = {
        '--_owe-share': getOweShare(summary.owingTotalInBase, summary.owedTotalInBase),
    };
    const hasCurrencies = totals.length > 0;
    const isByCurrencyShown = hasCurrencies && (isUnavailable || isByCurrencyOpen);

    return (
        <PaneCard title={t('friends:desktop.totals.title')}>
            <div className={styles.body}>
                <div className={styles.net}>
                    <span
                        className={cx(
                            styles.hero,
                            !isUnavailable && direction === 'owed' && styles.owedText,
                            !isUnavailable && direction === 'owe' && styles.oweText,
                        )}
                        data-kind={isUnavailable ? 'unavailable' : (direction ?? 'settled')}
                    >
                        {isUnavailable ? (
                            t('dashboard:groupsCard.unavailable')
                        ) : (
                            <Amount
                                money={net}
                                tokenCode={net.currency}
                                customPrefix={summary.isNetConverted ? '~' : undefined}
                                type="summary"
                            />
                        )}
                    </span>
                    {caption ? (
                        <span
                            className={cx(
                                styles.netCaption,
                                direction === 'owed' && styles.owedText,
                                direction === 'owe' && styles.oweText,
                            )}
                        >
                            {caption}
                        </span>
                    ) : null}
                </div>
                {isUnavailable ? null : (
                    <div className={styles.split}>
                        <div className={styles.bar} aria-hidden="true" style={barStyle}>
                            {isZero(summary.owingTotalInBase) ? null : <i className={styles.owe} />}
                            {isZero(summary.owedTotalInBase) ? null : <i className={styles.owed} />}
                        </div>
                        <SumEnds
                            owe={summary.owingTotalInBase}
                            owed={summary.owedTotalInBase}
                            isOweApprox={summary.isOwingConverted}
                            isOwedApprox={summary.isOwedConverted}
                            type="summary"
                        />
                    </div>
                )}
                {isUnavailable || !hasCurrencies ? null : (
                    <span>
                        <Button
                            variant="tertiary"
                            size="sm"
                            aria-expanded={isByCurrencyOpen}
                            aria-controls={byCurrencyId}
                            leadingIcon={isByCurrencyOpen ? <ChevronUpIcon /> : <ChevronDownIcon />}
                            onClick={() => setIsByCurrencyOpen(open => !open)}
                        >
                            {t('friends:desktop.totals.byCurrency')}
                        </Button>
                    </span>
                )}
            </div>
            <div id={byCurrencyId} hidden={!isByCurrencyShown}>
                {isByCurrencyShown ? (
                    <ul
                        className={styles.totals}
                        aria-label={t('friends:desktop.totals.byCurrency')}
                    >
                        {totals.map(({ currency, owe, owed }) => (
                            <li key={currency} className={styles.total}>
                                <span className={styles.code}>{currency}</span>
                                <div className={styles.split}>
                                    <SumEnds owe={owe} owed={owed} />
                                </div>
                            </li>
                        ))}
                    </ul>
                ) : null}
            </div>
        </PaneCard>
    );
};

interface Props {
    /** The friends shown with a balance (after the search). */
    balanceFriends: readonly KnownUser[];
    /** The same friends' balances by currency (By currency). */
    currencyGroups: readonly FriendCurrencyGroup[];
    /** The list is still loading: the totals wait for it. */
    isLoading: boolean;
    /**
     * Any friend has a non-zero or an unreadable balance, before the search: the card stays while a search finds
     * only settled friends (then it says none of them has a balance).
     */
    hasBalances: boolean;
}

/**
 * USR-014, the Friends supporting pane from `lg` (#1235, board d1235 Friends 1440): Invite a
 * friend, then Totals while any friend has a balance. The page wraps it in the pane landmark
 * (SupportingPaneLayout). The totals wait for the rates' first load, as the group cards do.
 */
const FriendsPane = ({ balanceFriends, currencyGroups, isLoading, hasBalances }: Props) => {
    const { isLoading: isRatesLoading } = useFriendsConversion();
    const hasTotals = !isLoading && !isRatesLoading && hasBalances;

    return (
        <>
            <FriendsPaneInvite />
            {hasTotals ? (
                <FriendsPaneTotals
                    balanceFriends={balanceFriends}
                    currencyGroups={currencyGroups}
                />
            ) : null}
        </>
    );
};

export { FriendsPane };
