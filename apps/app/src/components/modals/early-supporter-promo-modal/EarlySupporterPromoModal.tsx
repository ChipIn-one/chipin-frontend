import { useEffect, useSyncExternalStore } from 'react';
import { ICON_SIZE } from '@chipin/tokens/theme';
import { Clock3Icon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useMatch, useSearchParams } from 'react-router-dom';

import { ROUTES } from 'constants/routes';
import { resolveSignInIntent, SIGN_IN_NEXT_PARAM } from 'helpers/url';
import { usePremiumPromo } from 'hooks/useKnownUsers';
import { useSelfUser } from 'hooks/useSelfUser';
import { useAuthStore } from 'store/authStore';
import { useConnectivityStore } from 'store/connectivityStore';
import { useOnboardingStore } from 'store/onboardingStore';

import { Badge } from 'basics/badges';
import { Button } from 'basics/buttons';
import { Sheet, StickyActionBar } from 'basics/overlays';
import { OPEN_DIALOG_SELECTOR, useIsDialogOpen } from 'components/offline-status';

import { formatPremiumDate, formatPromoCount, isPremiumActive, promoPlace } from './earlySupporter';
import { EarlySupporterHero } from './EarlySupporterHero';
import {
    addPromoPlace,
    closePromo,
    dropPromo,
    getOpenPromo,
    markPromoPending,
    openPendingPromo,
    type OpenPromo,
    readPromoStatus,
    subscribePromo,
} from './promoState';

import styles from './EarlySupporter.module.css';

/**
 * USR-038: mounted only while a promo is pending. It opens the promo at the first calm Home visit:
 * on the dashboard, online with the backend up, with no sign-in intent still to open (Create group
 * from `next=create-group`), no blocking update screen and no other sheet, dialog or full-screen
 * task open. A first task opened by a link (`/group/join/…`, `/friends/join/…`) is another route,
 * so the promo waits.
 */
const CalmHomeOpener = ({ userId, isBlocked }: { userId: string; isBlocked: boolean }) => {
    const isHome = useMatch(ROUTES.DASHBOARD) !== null;
    const [searchParams] = useSearchParams();
    const hasSignInIntent = resolveSignInIntent(searchParams.get(SIGN_IN_NEXT_PARAM)) !== null;
    const isOnline = useConnectivityStore(state => state.mode === 'online');
    const isOverlayOpen = useIsDialogOpen();
    // KB USR-111: while a first-run onboarding step is open nothing opens over it; the promo waits.
    const isOnboardingOpen = useOnboardingStore(state => state.isOpen);
    const isCalm =
        isHome && !hasSignInIntent && isOnline && !isOverlayOpen && !isOnboardingOpen && !isBlocked;

    useEffect(() => {
        if (!isCalm) {
            return undefined;
        }
        // Calm for a frame and a task, checked again before it opens: a Radix portal mounts in a
        // render after the commit that opened it, and one overlay may close and the next open in
        // the same task (a chained step). Any overlay seen meanwhile cancels this (a new render).
        let timeout: ReturnType<typeof setTimeout> | undefined;
        const frame = requestAnimationFrame(() => {
            timeout = setTimeout(() => {
                if (
                    document.querySelector(OPEN_DIALOG_SELECTOR) === null &&
                    !useOnboardingStore.getState().isOpen
                ) {
                    openPendingPromo(userId);
                }
            }, 0);
        });
        return () => {
            cancelAnimationFrame(frame);
            clearTimeout(timeout);
        };
    }, [isCalm, userId]);

    return null;
};

interface PromoSheetProps {
    promo: OpenPromo;
    subscriptionUntil: number;
}

/** The promo (es1118 2B): a Sheet on phone, a 560 Dialog from `sm`, one primary. */
const PromoSheet = ({ promo, subscriptionUntil }: PromoSheetProps) => {
    const { t, i18n } = useTranslation('landing');
    const locale = i18n.resolvedLanguage ?? i18n.language;
    const lines = [t('promo.intro')];

    if (promo.position !== null && promo.limit !== null) {
        lines.push(
            t('promo.position', {
                position: formatPromoCount(locale, promo.position),
                total: formatPromoCount(locale, promo.limit),
            }),
        );
    }

    return (
        <Sheet
            open
            onOpenChange={isOpen => {
                if (!isOpen) {
                    closePromo();
                }
            }}
            size="form-lg"
            titleInBody
            footer={
                <StickyActionBar
                    primary={
                        <Button variant="primary" onClick={closePromo}>
                            {t('promo.button')}
                        </Button>
                    }
                />
            }
        >
            <EarlySupporterHero
                isOverlayTitle
                title={t('promo.cardTitle')}
                badge={<Badge variant="warning">{t('promo.label')}</Badge>}
                lines={lines}
                footer={
                    <span className={styles.pill}>
                        <Clock3Icon size={ICON_SIZE.sm} aria-hidden />
                        {t('promo.freeUntil', {
                            date: formatPremiumDate(locale, subscriptionUntil, 'long'),
                        })}
                    </span>
                }
            />
        </Sheet>
    );
};

interface EarlySupporterPromoModalProps {
    /** A blocking screen is up (the update-required screen of the top layer): the promo waits. */
    isBlocked?: boolean;
}

/**
 * The early supporter promo (KB USR-037, USR-038). A new user's first sign-in with active Premium
 * marks the promo pending in this browser; it opens once, at the first calm Home visit, and is
 * recorded as seen as it opens, so it never comes back for that user here. An existing user never
 * gets it; a pending promo whose Premium ended is dropped.
 */
const EarlySupporterPromoModal = ({ isBlocked = false }: EarlySupporterPromoModalProps) => {
    const isNewUser = useAuthStore(state => state.isNewUser);
    const isBackendDown = useConnectivityStore(state => state.mode === 'backend-down');
    const user = useSelfUser();
    const userId = user?.id ?? null;
    const subscriptionUntil = user?.subscriptionUntil ?? null;
    const status = useSyncExternalStore(subscribePromo, () => readPromoStatus(userId));
    const openPromo = useSyncExternalStore(subscribePromo, getOpenPromo);
    const isActive = isPremiumActive(subscriptionUntil);
    const isNewUserPromo = isNewUser === true && isActive;
    // USR-036: the place is asked once, for a new user's first sign-in with active Premium, until
    // the promo is shown.
    const { remaining, limit, isResolved } = usePremiumPromo(
        isNewUserPromo && (status === 'absent' || status === 'pending'),
    );

    useEffect(() => {
        if (userId !== null && isNewUserPromo && status === 'absent') {
            markPromoPending(userId);
        }
    }, [userId, isNewUserPromo, status]);

    useEffect(() => {
        const place = promoPlace(remaining, limit);
        if (userId !== null && isNewUserPromo && status === 'pending' && place !== null) {
            addPromoPlace(userId, place);
        }
    }, [userId, isNewUserPromo, status, remaining, limit]);

    useEffect(() => {
        if (userId !== null && status === 'pending' && !isPremiumActive(subscriptionUntil)) {
            dropPromo(userId);
        }
    }, [userId, status, subscriptionUntil]);

    // Unmounted (a remount of the shell): nothing stays open for the next mount.
    useEffect(() => closePromo, []);

    if (openPromo !== null && openPromo.userId === userId && subscriptionUntil !== null) {
        // The unavailable screen covers the app: the promo goes with it (it is already seen).
        return isBackendDown ? null : (
            <PromoSheet promo={openPromo} subscriptionUntil={subscriptionUntil} />
        );
    }
    // A new user's promo opens once the counter answered (with or without a place); a promo left
    // pending by an earlier session opens without asking.
    const isPlaceSettled = isNewUser !== true || isResolved;
    return userId !== null && status === 'pending' && isActive && isPlaceSettled ? (
        <CalmHomeOpener userId={userId} isBlocked={isBlocked} />
    ) : null;
};

export { EarlySupporterPromoModal };
