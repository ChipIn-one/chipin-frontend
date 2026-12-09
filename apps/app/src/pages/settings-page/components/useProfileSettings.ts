import { useRef } from 'react';

import { userSex } from 'entities/users';
import { toast } from 'helpers/toast';
import { useSelfUser, useUserSetting } from 'hooks/useSelfUser';
import { useUpdateSelf } from 'hooks/useUserMutations';

const SEX_OPTIONS = ['male', 'female'] as const;
/** One failure toast for the gender setting: a newer choice dismisses it (#470 R1). */
const SEX_SAVE_TOAST_ID = 'settings-sex-save';

type Sex = (typeof SEX_OPTIONS)[number];

const isSex = (value: string): value is Sex => value === 'male' || value === 'female';

/**
 * The Profile settings of the phone section and the desktop Profile card (#470, #1235): the
 * display name commit and the gender choice with its failure toast (USR-096).
 */
const useProfileSettings = () => {
    const user = useSelfUser();
    const sex = useUserSetting(userSex);
    const { updateSelf } = useUpdateSelf();
    // The user's latest gender choice: a Retry of an older failed value must not overwrite it.
    const latestSexChoice = useRef<Sex | undefined>(undefined);

    const onDisplayNameCommit = (displayName: string) => {
        if (displayName === user?.displayName) {
            return;
        }

        void updateSelf({ displayName });
    };

    // Optimistic: a failed save rolls the control back and its toast offers Retry. Every new save
    // dismisses the previous failure toast, and a Retry left over from an older choice does nothing.
    // A save replaced by a newer choice while queued or in flight shows no toast when it fails.
    const saveSex = (value: Sex) => {
        toast.dismiss(SEX_SAVE_TOAST_ID);
        latestSexChoice.current = value;
        void updateSelf(
            { settings: { sex: value } },
            {
                toastId: SEX_SAVE_TOAST_ID,
                isStale: () => latestSexChoice.current !== value,
                onRetry: () => {
                    if (latestSexChoice.current === value) {
                        saveSex(value);
                    }
                },
            },
        );
    };

    const onSexChange = (value: string) => {
        if (isSex(value) && value !== sex) {
            saveSex(value);
        }
    };

    return { user, sex, onDisplayNameCommit, onSexChange };
};

export { SEX_OPTIONS, useProfileSettings };
