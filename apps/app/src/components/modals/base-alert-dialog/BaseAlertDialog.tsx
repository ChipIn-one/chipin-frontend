import { isValidElement, type ReactNode } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';

import { ConfirmSheet } from 'basics/overlays';

interface Props {
    triggerElement?: ReactNode;
    /** Extra content under the description: a warning banner, a pick the action needs. */
    content?: ReactNode;
    /** A lucide icon for the 48 tile of the phone action sheet. */
    icon?: ReactNode;
    /** The tile in the warning roles (a blocked action). */
    tileTone?: 'warning';
    /** Replaces "Cancel". */
    cancelLabel?: string;
    title: string;
    description: string;
    actionLabel: string;
    /** `PROP_COLOR.danger` draws the destructive action; any other colour, the primary one. */
    actionColor: (typeof PROP_COLOR)[keyof typeof PROP_COLOR];
    isActionDisabled?: boolean;
    isActionLoading?: boolean;
    isOpened: boolean;
    setIsOpened: (isOpen: boolean) => void;
    onAction: () => Promise<void>;
}

/**
 * A thin adapter over the DS `ConfirmSheet` (#1010): an action sheet on phone (the action first,
 * Cancel tertiary under it), a 400 confirm dialog from `sm`. A pending action keeps it open, with
 * Cancel disabled and no dismissal; a failed one keeps it open (the action owns its error).
 */
const BaseAlertDialog = ({
    triggerElement,
    content,
    icon,
    tileTone,
    cancelLabel,
    title,
    description,
    actionLabel,
    actionColor,
    isActionDisabled = false,
    isActionLoading,
    isOpened,
    setIsOpened,
    onAction,
}: Props) => (
    <ConfirmSheet
        open={isOpened}
        onOpenChange={setIsOpened}
        trigger={isValidElement(triggerElement) ? triggerElement : undefined}
        icon={icon}
        tileTone={tileTone}
        cancelLabel={cancelLabel}
        title={title}
        description={description}
        actionLabel={actionLabel}
        tone={actionColor === PROP_COLOR.danger ? 'destructive' : 'neutral'}
        isActionDisabled={isActionDisabled}
        pending={isActionLoading}
        onAction={onAction}
    >
        {content}
    </ConfirmSheet>
);

export { BaseAlertDialog };
