import { isValidElement, type ReactNode } from 'react';

import { Dialog } from 'basics/overlays';

interface Props {
    triggerElement?: ReactNode;
    content: ReactNode;
    title: string;
    accessibleDescription: string;
    isOpened?: boolean;
    setIsOpened?: (isOpen: boolean) => void;
}

/**
 * A thin adapter over the DS `Dialog` (#1010). No production caller is left since #1036 replaced
 * `InviteQRModal` with the InviteSheet; new code uses `basics/overlays` directly.
 */
const BaseModal = ({
    triggerElement,
    title,
    accessibleDescription,
    content,
    isOpened,
    setIsOpened,
}: Props) => (
    <Dialog
        open={isOpened}
        onOpenChange={setIsOpened}
        trigger={isValidElement(triggerElement) ? triggerElement : undefined}
        title={title}
        description={accessibleDescription}
    >
        {content}
    </Dialog>
);

export { BaseModal };
