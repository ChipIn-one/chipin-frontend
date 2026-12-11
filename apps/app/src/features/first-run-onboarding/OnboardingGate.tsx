import { type ReactNode, useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { useRequiresOnline } from 'hooks/useRequiresOnline';
import { useSelfUser, useSessionSelfLoad } from 'hooks/useSelfUser';
import { useTabUserId } from 'hooks/useTabUserId';
import { AUTH_STATUS, SESSION_MODE } from 'store/authConstants';
import { useAuthStore } from 'store/authStore';
import { isOnboardingPending, useOnboardingStore } from 'store/onboardingStore';

import { PageLoader } from 'basics/PageLoader';
import { useIsDialogOpen } from 'components/offline-status';

import { CurrencyStep } from './components/CurrencyStep';
import { HowItWorksStep } from './components/HowItWorksStep';

interface Props {
    /** The page the sign-in or the link leads to (the protected route's `Outlet`). */
    children: ReactNode;
}

/**
 * KB USR-110..USR-116 (#140): first-run onboarding in front of the protected pages. While
 * onboarding is pending for this tab's user on this device (USR-110) and the backend confirmed
 * the user in this session (an online session whose self load answered, USR-111), step 1 is shown
 * in place of the page; the address stays, so the page the sign-in or the link leads to (the
 * default page, an invite confirmation of AUTH-075, Create group of AUTH-080, any app link of
 * AUTH-073) is kept, also across a reload, and opens when onboarding ends; it is not mounted
 * before, so AUTH-080's offline check runs at that moment. Step 2 follows a saved step 1 only.
 *
 * While the confirming load still runs, before any page was shown, the loader holds the page.
 * Offline, or on data saved on the device, no step is shown and the page works as usual. If the
 * user is confirmed later, once a page is shown, step 1 waits until no sheet, dialog or full-screen
 * task is open. While a step is open, the store says so: the early supporter promo waits (USR-038).
 */
const OnboardingGate = ({ children }: Props) => {
    const userId = useTabUserId();
    // Re-rendered when this tab marks or clears a pending mark (the mark itself is on the device).
    useOnboardingStore(state => state.markRevision);
    const { step2UserId, completeStep1, finishStep2, setIsOpen } = useOnboardingStore(
        useShallow(state => ({
            step2UserId: state.step2UserId,
            completeStep1: state.completeStep1,
            finishStep2: state.finishStep2,
            setIsOpen: state.setIsOpen,
        })),
    );
    const { status, sessionMode } = useAuthStore(
        useShallow(state => ({ status: state.status, sessionMode: state.sessionMode })),
    );
    const sessionLoad = useSessionSelfLoad();
    const queryUser = useSelfUser();
    const isNetworkBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.userSettings);
    const isDialogOpen = useIsDialogOpen();
    const [wasPageShown, setWasPageShown] = useState(false);
    // Step 1 stays once shown for this user, until it is saved (a reload of the session meanwhile
    // does not take it away).
    const [step1UserId, setStep1UserId] = useState<string | null>(null);

    const isSignedIn = status === AUTH_STATUS.AUTHENTICATED;
    const isOnlineSession = isSignedIn && sessionMode === SESSION_MODE.ONLINE;
    const isPending = isSignedIn && isOnboardingPending(userId);
    const confirmedUser =
        isOnlineSession &&
        sessionLoad.status === 'loaded' &&
        sessionLoad.isConfirmed &&
        sessionLoad.user !== null &&
        sessionLoad.user.id === userId
            ? sessionLoad.user
            : null;
    const isStep2 = isSignedIn && userId !== undefined && step2UserId === userId;
    const canStartStep1 =
        isPending && confirmedUser !== null && (!wasPageShown || !isDialogOpen) && !isStep2;
    const isStep1 = isPending && !isStep2 && (step1UserId === userId || canStartStep1);
    // The confirming load of a pending user still runs: hold the page, it may not open first.
    const isWaiting =
        !isStep1 &&
        !isStep2 &&
        !wasPageShown &&
        isPending &&
        isOnlineSession &&
        !isNetworkBlocked &&
        sessionLoad.status === 'loading';
    const isOpen = isStep1 || isStep2 || isWaiting;

    if (canStartStep1 && userId !== undefined && step1UserId !== userId) {
        setStep1UserId(userId);
    }
    if (!isOpen && !wasPageShown) {
        setWasPageShown(true);
    }

    useEffect(() => {
        setIsOpen(isOpen);
    }, [isOpen, setIsOpen]);
    useEffect(
        () => () => {
            setIsOpen(false);
        },
        [setIsOpen],
    );

    const user = queryUser?.id === userId ? queryUser : (confirmedUser ?? sessionLoad.user);

    if (isStep2) {
        return <HowItWorksStep onDone={finishStep2} />;
    }
    if (isStep1 && userId !== undefined && user !== null && user.id === userId) {
        return (
            <CurrencyStep
                user={user}
                onSaved={() => {
                    completeStep1(userId);
                }}
            />
        );
    }
    if (isOpen) {
        return <PageLoader />;
    }
    return children;
};

export { OnboardingGate };
