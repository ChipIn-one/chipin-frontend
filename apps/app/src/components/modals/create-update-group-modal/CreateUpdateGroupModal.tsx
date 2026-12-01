import { isValidElement, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { Group } from 'entities/groups';
import { useIsGroupFormSaving } from 'hooks/useGroupMutations';

import { FullScreenTask } from 'basics/overlays';

import { CreateGroupForm, UpdateGroupForm } from './components';

type Props = {
    /** The trigger; without one the modal opens only by `defaultOpen`. */
    children?: React.ReactNode;
    /** Open on mount (AUTH-080: Create group from the sign-in intent), then as usual. */
    defaultOpen?: boolean;
} & ({ type: 'create' } | { type: 'update'; /** The group being edited. */ group: Group });

/**
 * New group and Edit group (Comp-Overlays, #1010): a FullScreenTask on phone (a form, L7: close
 * left, the StickyActionBar with the one primary), a 560 Dialog from `sm`. The close control is
 * the only exit (no Cancel); while saving nothing dismisses it; unsaved input asks to discard.
 */
const CreateUpdateGroupModal = ({ children, defaultOpen = false, ...target }: Props) => {
    const { t } = useTranslation('group');
    const isCreateMode = target.type === 'create';
    const isSaving = useIsGroupFormSaving();
    const [isModalOpened, setIsModalOpened] = useState(defaultOpen);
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
