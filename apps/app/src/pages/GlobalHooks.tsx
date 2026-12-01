import { useCheckPwa } from 'hooks/pwaHooks';
import { useAuthToasts } from 'hooks/useAuthToasts';
import { useCheckSignIn } from 'hooks/useCheckSignIn';
import { useSyncAppMode } from 'hooks/useSyncAppMode';
import { useSyncUserSettings } from 'hooks/useSyncUserSettings';

const GlobalHooks = () => {
    // Permanent hooks
    useCheckPwa();
    useSyncUserSettings();
    useSyncAppMode();

    // Only mount hooks
    useCheckSignIn();
    useAuthToasts();

    return null;
};

export { GlobalHooks };
