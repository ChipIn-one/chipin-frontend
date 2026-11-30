import { isValidElement } from 'react';
import { useTranslation } from 'react-i18next';

import { Sheet } from 'basics/overlays';
import { SignInPanel } from 'components/sign-in-panel';

interface Props {
    children?: React.ReactNode;
    isOpened?: boolean;
    onOpenChange?: (isOpen: boolean) => void;
}

/**
 * The sign-in prompt (AUTH-079): the shared `SignInPanel`, the same content as `/login`. The Sheet
 * header carries the title "Sign in to ChipIn" (DS overlay, #1066), so the panel omits its own
 * heading.
 */
const AuthModal = ({ children, isOpened, onOpenChange }: Props) => {
    const { t } = useTranslation('auth');

    return (
        // Picking a sign-in provider (L7): a Sheet on phone, a 480 Dialog from `sm`.
        <Sheet
            trigger={isValidElement(children) ? children : undefined}
            title={t('title')}
            description={t('subtitle')}
            open={isOpened}
            onOpenChange={onOpenChange}
        >
            <SignInPanel heading="none" />
        </Sheet>
    );
};

export { AuthModal };
