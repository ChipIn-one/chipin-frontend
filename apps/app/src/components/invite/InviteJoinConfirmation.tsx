import { PROP_COLOR } from '@chipin/tokens/theme';
import { Avatar, Box, Card, Flex, Heading, Inset, Skeleton, Text } from '@radix-ui/themes';
import { LinkIcon, type LucideIcon, ShieldCheckIcon, UserPlusIcon, UsersIcon } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import { useIsMobile } from 'hooks/common';
import type { InviteConfirmationStatus } from 'hooks/useInviteConfirmation';

import { Button } from 'basics/buttons';
import { ResultScreen } from 'basics/result-screen';
import { OnlineOnly } from 'components/online-only';

import styles from './InviteJoinConfirmation.module.css';

type InviteJoinVariant = 'group' | 'friend';

/**
 * #1289 (o1180 board h): what the group JoinScreen shows of the group. Without it a group invite
 * keeps the friend layout's icon tile.
 */
interface InviteJoinGroupDetails {
    /** The cover, on top: edge to edge on a phone, the top of the card from sm (`placement`). */
    renderCover: (placement: 'band' | 'card') => ReactNode;
    /** The meta line under the title (the member count; the type before it after #327). */
    meta?: ReactNode;
    /** The preview is loading: the title and the meta line are skeletons. */
    isLoading: boolean;
}

interface Props {
    /** Which invite this is: picks the icon tile (friend) or the group layout (`group` details). */
    variant: InviteJoinVariant;
    /** #1289: the group JoinScreen (cover, meta line, privacy line, Join group over Not now). */
    group?: InviteJoinGroupDetails;
    status: InviteConfirmationStatus;
    errorMessage?: string;
    title: string;
    description: string;
    confirmLabel: string;
    cancelLabel: string;
    retryLabel: string;
    invalidTitle: string;
    invalidDescription: string;
    goHomeLabel: string;
    onConfirm: () => void;
    onCancel: () => void;
}

interface IconTile {
    Icon: LucideIcon;
    color: ComponentProps<typeof Avatar>['color'];
}

// Decorative tiles through `PROP_COLOR`; the friend tile is the accent.
const ICON_TILES: Record<InviteJoinVariant, IconTile> = {
    group: { Icon: UsersIcon, color: PROP_COLOR.success },
    friend: { Icon: UserPlusIcon, color: PROP_COLOR.accent },
};

const TRUST_ICON_SIZE = 16;

// The primary button never gets autoFocus: Enter or a double tap right after the
// screen opens must not join before the user has read it.
const InviteJoinConfirmation = ({
    variant,
    group,
    status,
    errorMessage,
    title,
    description,
    confirmLabel,
    cancelLabel,
    retryLabel,
    invalidTitle,
    invalidDescription,
    goHomeLabel,
    onConfirm,
    onCancel,
}: Props) => {
    const isMobile = useIsMobile();
    const isInvalid = status === 'invalid';
    const isError = status === 'error';
    const { Icon, color: iconColor } = ICON_TILES[variant];
    const buttonSize = isMobile ? 'md' : 'sm';

    // An invalid or expired invite is a result screen (#1011): a danger tile, one way home.
    if (isInvalid) {
        return (
            <ResultScreen
                icon={LinkIcon}
                tone="danger"
                title={invalidTitle}
                description={invalidDescription}
                action={
                    <Button variant="primary" fullWidth onClick={onCancel}>
                        {goHomeLabel}
                    </Button>
                }
            />
        );
    }

    // #1289 (o1180 board h, i1289-Wide 1b): cover, "Join {group}?", the meta line, the privacy line
    // with a shield; Join group (primary, full width) over Not now (tertiary), on a phone pinned
    // at the bottom, from sm at the end of the 480 card. One primary; nothing focused on open.
    if (group) {
        const joinIsBusy = status === 'joining' || status === 'waiting';
        const groupContent = (
            <Flex direction="column" gap="3">
                <Heading as="h1" size="6">
                    <Skeleton loading={group.isLoading}>{title}</Skeleton>
                </Heading>
                {group.isLoading ? (
                    <Skeleton width="120px" height="20px" data-invite-join-meta />
                ) : group.meta === undefined ? null : (
                    <Text as="p" size="2" color={PROP_COLOR.neutral} data-invite-join-meta>
                        {group.meta}
                    </Text>
                )}
                <Flex align="start" gap="2">
                    <Text color={PROP_COLOR.neutral} className={styles.trustIcon}>
                        <ShieldCheckIcon size={TRUST_ICON_SIZE} aria-hidden="true" />
                    </Text>
                    <Text as="p" size="2" color={PROP_COLOR.neutral}>
                        {description}
                    </Text>
                </Flex>
                {isError && (
                    <Text as="p" size="2" color={PROP_COLOR.danger} role="alert">
                        {errorMessage}
                    </Text>
                )}
            </Flex>
        );
        // The DOM order is the visual order: the primary, then the tertiary under it.
        const groupActions = (
            <Flex direction="column" gap="2" data-invite-join-actions>
                <OnlineOnly action={ONLINE_ONLY_ACTIONS.inviteAccept} isFullWidth>
                    <Button variant="primary" fullWidth loading={joinIsBusy} onClick={onConfirm}>
                        {isError ? retryLabel : confirmLabel}
                    </Button>
                </OnlineOnly>
                <Button variant="tertiary" fullWidth onClick={onCancel}>
                    {isError ? goHomeLabel : cancelLabel}
                </Button>
            </Flex>
        );

        if (isMobile) {
            return (
                <Flex
                    direction="column"
                    flexGrow="1"
                    gap="5"
                    pb="2"
                    data-invite-join-layout="phone"
                >
                    {group.renderCover('band')}
                    <Flex direction="column" flexGrow="1">
                        {groupContent}
                    </Flex>
                    {groupActions}
                </Flex>
            );
        }

        return (
            <Flex justify="center" px="4" pt="6" data-invite-join-layout="card">
                <Box width="100%" maxWidth="480px">
                    <Card size="3">
                        <Inset clip="padding-box" side="top" pb="current">
                            {group.renderCover('card')}
                        </Inset>
                        <Flex direction="column" gap="5">
                            {groupContent}
                            {groupActions}
                        </Flex>
                    </Card>
                </Box>
            </Flex>
        );
    }

    const content = (
        <Flex direction="column" gap="4">
            {/* Decorative: Radix `Avatar` passes extra props to its image, so the wrapper hides it. */}
            <Flex aria-hidden>
                <Avatar
                    size={isMobile ? '5' : '4'}
                    variant="soft"
                    color={iconColor}
                    fallback={<Icon size={isMobile ? 24 : 20} />}
                />
            </Flex>
            <Heading as="h1" size={isMobile ? '6' : '5'}>
                {title}
            </Heading>
            <Text as="p" size={isMobile ? '3' : '2'} color={PROP_COLOR.neutral}>
                {description}
            </Text>
            {isError && (
                <Text as="p" size={isMobile ? '3' : '2'} color={PROP_COLOR.danger} role="alert">
                    {errorMessage}
                </Text>
            )}
        </Flex>
    );

    // The DOM order is secondary, then primary (Cancel, Join at the end of the card row); the phone
    // column is reversed, so there the full-width primary sits above the secondary.
    const actions = (
        <Flex
            direction={isMobile ? 'column-reverse' : 'row'}
            justify="end"
            gap="3"
            wrap={isMobile ? 'nowrap' : 'wrap'}
            data-invite-join-actions
        >
            <Button variant="secondary" size={buttonSize} onClick={onCancel}>
                {isError ? goHomeLabel : cancelLabel}
            </Button>
            <OnlineOnly action={ONLINE_ONLY_ACTIONS.inviteAccept} isFullWidth={isMobile}>
                <Box width={isMobile ? '100%' : undefined} asChild>
                    <Button
                        variant="primary"
                        size={buttonSize}
                        loading={status === 'joining' || status === 'waiting'}
                        onClick={onConfirm}
                    >
                        {isError ? retryLabel : confirmLabel}
                    </Button>
                </Box>
            </OnlineOnly>
        </Flex>
    );

    // Phone: no card. The page grows into the free height of `BareLayout` (a flex column below the
    // header, the offline banner included), the content is centred in it, the actions at the bottom.
    if (isMobile) {
        return (
            <Flex
                direction="column"
                flexGrow="1"
                gap="5"
                pt="4"
                pb="2"
                data-invite-join-layout="phone"
            >
                <Flex direction="column" justify="center" flexGrow="1">
                    {content}
                </Flex>
                {actions}
            </Flex>
        );
    }

    return (
        <Flex justify="center" px="4" pt="6" data-invite-join-layout="card">
            <Box width="100%" maxWidth="480px">
                <Card size="3">
                    <Flex direction="column" gap="4">
                        {content}
                        {actions}
                    </Flex>
                </Card>
            </Box>
        </Flex>
    );
};

export { InviteJoinConfirmation };
export type { InviteJoinGroupDetails, InviteJoinVariant };
