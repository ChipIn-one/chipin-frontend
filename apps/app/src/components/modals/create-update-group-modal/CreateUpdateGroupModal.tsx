import { isValidElement, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { Group } from 'entities/groups';
import { useIsGroupFormSaving } from 'hooks/useGroupMutations';

import { FullScreenTask } from 'basics/overlays';

import { CreateGroupForm, UpdateGroupForm } from './components';

type Props = {
    /** The trigger; omitted when the modal is controlled (opened from a menu item) or opens only
     * by `defaultOpen`. */
    children?: React.ReactNode;
    /** Open on mount (AUTH-080: Create group from the sign-in intent), then as usual. */
    defaultOpen?: boolean;
    /** Controlled open state (#1098: the group actions menu opens Edit group). */
    isOpened?: boolean;
    onOpenChange?: (isOpen: boolean) => void;
} & ({ type: 'create' } | { type: 'update'; /** The group being edited. */ group: Group });

/**
 * New group and Edit group (Comp-Overlays, #1010): a FullScreenTask on phone (a form, L7: close
 * left, the StickyActionBar with the one primary), a 560 Dialog from `sm`. The close control is
 * the only exit (no Cancel); while saving nothing dismisses it; unsaved input asks to discard.
 */
const CreateUpdateGroupModal = ({
    children,
    defaultOpen = false,
    isOpened,
    onOpenChange: onOpenChangeProp,
    ...target
}: Props) => {
    const { t } = useTranslation('group');
    const isCreateMode = target.type === 'create';
    // A group write runs, or New group reads the groups before a Retry (#1292): nothing dismisses.
    const [isFormBusy, setIsFormBusy] = useState(false);
    const isGroupWriteRunning = useIsGroupFormSaving();
    const isSaving = isGroupWriteRunning || isFormBusy;
    const [isModalOpenedInternal, setIsModalOpenedInternal] = useState(defaultOpen);
    const isModalOpened = isOpened ?? isModalOpenedInternal;
    const setIsModalOpened = (isOpen: boolean) => {
        setIsModalOpenedInternal(isOpen);
        onOpenChangeProp?.(isOpen);
    };
    // Reported by the open form: unsaved input makes close, scrim and Escape ask to discard.
    const [isDirty, setIsDirty] = useState(false);

    const formKey = isModalOpened ? (target.type === 'create' ? 'create' : target.group.id) : null;

    const onOpenChange = (isOpen: boolean) => {
        if (!isOpen && isSaving) {
            return;
        }

        setIsModalOpened(isOpen);
        if (!isOpen) {
            setIsDirty(false);
        }
    };

    // A saved form closes without asking.
    const onSaved = () => {
        setIsModalOpened(false);
        setIsDirty(false);
    };

    return (
        <FullScreenTask
            open={isModalOpened}
            onOpenChange={onOpenChange}
            trigger={isValidElement(children) ? children : undefined}
            title={isCreateMode ? t('modal.titleCreate') : t('modal.titleEdit')}
            description={isCreateMode ? t('modal.descriptionCreate') : t('modal.descriptionEdit')}
            busy={isSaving}
            dirty={isDirty}
            ownBody
        >
            {target.type === 'create' ? (
                <CreateGroupForm
                    key={String(formKey)}
                    onClose={onSaved}
                    onDirtyChange={setIsDirty}
                    onBusyChange={setIsFormBusy}
                />
            ) : (
                <UpdateGroupForm
                    key={String(formKey)}
                    group={target.group}
                    onClose={onSaved}
                    onDirtyChange={setIsDirty}
                />
            )}
        </FullScreenTask>
    );
};

export { CreateUpdateGroupModal };
