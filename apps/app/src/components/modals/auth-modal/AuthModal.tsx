import { useTranslation } from 'react-i18next';

import { SignInPanel } from 'components/sign-in-panel';

import { BaseModal } from '../base-modal';
import { OverlayBody } from '../components';

interface Props {
    children?: React.ReactNode;
    isOpened?: boolean;
    onOpenChange?: (isOpen: boolean) => void;
}

/**
 * The sign-in prompt (AUTH-079): the shared `SignInPanel`, the same content as `/login`. The
 * panel shows "Sign in to ChipIn" as its h2 under the logo (board 1 b); the dialog title names
 * the dialog but stays visually hidden, so the header shows only the close button.
 */
const AuthModal = ({ children, isOpened, onOpenChange }: Props) => {
    const { t } = useTranslation('auth');

    return (
        <BaseModal
            triggerElement={children}
            title={t('title')}
            isTitleVisuallyHidden
            accessibleDescription={t('subtitle')}
            content={
                <OverlayBody fillHeight>
                    <SignInPanel titleAs="h2" />
                </OverlayBody>
            }
            isOpened={isOpened}
            setIsOpened={onOpenChange}
        />
    );
};

export { AuthModal };
