import { isValidElement, useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { type DialogSize, Sheet } from 'basics/overlays';

import type { ModalNavigation, ModalRoute } from './types';

interface Props<RouteId extends string> {
    initialRoute: RouteId;
    routes: Record<RouteId, ModalRoute<RouteId>>;
    isOpened: boolean;
    onOpenChange: (isOpen: boolean) => void;
    triggerElement?: ReactNode;
    /** The Dialog width from `sm` (the Sheet of the phone becomes a Dialog there). */
    size?: DialogSize;
    isCloseDisabled?: boolean;
    isBackDisabled?: boolean;
}

interface NavigationState<RouteId extends string> {
    route: RouteId;
    history: RouteId[];
}

/**
 * A multi-step Sheet (a Dialog from `sm`): one overlay node whose title, body and Back follow the
 * current route. Each route lays out its own `OverlayScroll` and `StickyActionBar` (`ownBody`).
 */
const ModalRouter = <RouteId extends string>({
    initialRoute,
    routes,
    isOpened,
    onOpenChange,
    triggerElement,
    size,
    isCloseDisabled = false,
    isBackDisabled = false,
}: Props<RouteId>) => {
    const [navigationState, setNavigationState] = useState<NavigationState<RouteId>>({
        route: initialRoute,
        history: [],
    });
    const [previousIsOpened, setPreviousIsOpened] = useState(isOpened);

    // A parent may close the controlled dialog without triggering onOpenChange.
    // Reset on the prop transition so reopening cannot restore a stale step; an opening starts
    // on the initial route as it is then (a flow may open on a later step, GRP-064).
    if (previousIsOpened !== isOpened) {
        setPreviousIsOpened(isOpened);
        setNavigationState({ route: initialRoute, history: [] });
    }

    const titleRef = useRef<HTMLHeadingElement>(null);
    const previousRouteRef = useRef(initialRoute);

    const onReset = useCallback(() => {
        setNavigationState(state => {
            if (state.route === initialRoute && state.history.length === 0) {
                return state;
            }
            return { route: initialRoute, history: [] };
        });
    }, [initialRoute]);

    const onDialogOpenChange = useCallback(
        (nextIsOpen: boolean) => {
            if (!nextIsOpen) {
                onReset();
            }
            onOpenChange(nextIsOpen);
        },
        [onOpenChange, onReset],
    );

    const onPush = useCallback((route: RouteId) => {
        setNavigationState(state =>
            state.route === route ? state : { route, history: [...state.history, state.route] },
        );
    }, []);

    const onReplace = useCallback((route: RouteId) => {
        setNavigationState(state => {
            if (state.route === route) {
                return state;
            }
            // Replacing with the previous screen should not leave a no-op Back step.
            if (state.history[state.history.length - 1] === route) {
                return { route, history: state.history.slice(0, -1) };
            }
            return { ...state, route };
        });
    }, []);

    const onBack = useCallback(() => {
        setNavigationState(state => {
            const previousRoute = state.history[state.history.length - 1];
            if (previousRoute === undefined) {
                return state;
            }
            const history = state.history.slice(0, -1);
            return { route: previousRoute, history };
        });
    }, []);

    useLayoutEffect(() => {
        if (isOpened && previousRouteRef.current !== navigationState.route) {
            titleRef.current?.focus({ preventScroll: true });
        }
        previousRouteRef.current = navigationState.route;
    }, [isOpened, navigationState.route]);

    const navigation: ModalNavigation<RouteId> = {
        currentRoute: navigationState.route,
        canGoBack: navigationState.history.length > 0,
        push: onPush,
        replace: onReplace,
        back: onBack,
        close: () => onDialogOpenChange(false),
    };
    const activeRoute = routes[navigationState.route];

    return (
        <Sheet
            open={isOpened}
            onOpenChange={onDialogOpenChange}
            trigger={isValidElement(triggerElement) ? triggerElement : undefined}
            size={size}
            title={activeRoute.title}
            description={activeRoute.accessibleDescription}
            busy={isCloseDisabled}
            onBack={navigation.canGoBack ? onBack : undefined}
            isBackDisabled={isBackDisabled}
            titleRef={titleRef}
            ownBody
        >
            {activeRoute.render(navigation)}
        </Sheet>
    );
};

export { ModalRouter };
