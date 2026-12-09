import { useState } from 'react';
import { PROP_COLOR } from '@chipin/tokens/theme';
import { Flex, Spinner, Text } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';

import { ONLINE_ONLY_ACTIONS } from 'constants/onlineOnlyActions';
import type { Group } from 'entities/groups';
import { toastGroupWriteError, useUpdateGroup } from 'hooks/useGroupMutations';
import { useRequiresOnline } from 'hooks/useRequiresOnline';

import { ListRow, RowSwitch } from 'basics/list';

interface Props {
    group: Group;
    /** The switch's change was saved (the desktop form's card head confirms it, GRP-066). */
    onSaved?: () => void;
    /**
     * When the row says "Updating debt simplification…": `any` group update (the list, as before
     * GRP-066), or only its `own` write (the desktop form, where the other fields save too).
     */
    pendingStatus?: 'any' | 'own';
}

/**
 * The Simplify debts switch row of the group settings (`GRP-023`, `SMP-002`: the owner changes
 * it; a member sees it disabled with the reason). A row of a `List`; the phone tab and the desktop
 * form (GRP-066) both show it.
 */
const GroupSimplifyDebtsRow = ({ group, onSaved, pendingStatus = 'any' }: Props) => {
    const { t } = useTranslation(['group', 'common', 'toasts']);
    const { updateGroup, isPending: isGroupUpdatePending } = useUpdateGroup();
    const isGroupOwner = group.role === 'OWNER';
    const simplifyDebtsValue: unknown = group.simplifyDebts;
    const isSimplifyDebtsSupported = typeof simplifyDebtsValue === 'boolean';
    const isSimplifyDebtsEnabled = isSimplifyDebtsSupported && simplifyDebtsValue;
    const isGroupUpdateBlocked = useRequiresOnline(ONLINE_ONLY_ACTIONS.groupUpdate);
    // Any group update disables the switch while it runs; the status line follows `pendingStatus`.
    const [isOwnUpdatePending, setIsOwnUpdatePending] = useState(false);
    const isUpdatingShown = pendingStatus === 'own' ? isOwnUpdatePending : isGroupUpdatePending;

    const onSimplifyDebtsChange = (nextValue: boolean): void => {
        if (
            !isGroupOwner ||
            !isSimplifyDebtsSupported ||
            isGroupUpdatePending ||
            isGroupUpdateBlocked
        ) {
            return;
        }

        setIsOwnUpdatePending(true);
        void updateGroup({ groupId: group.id, simplifyDebts: nextValue })
            .then(
                () => onSaved?.(),
                (error: unknown) => {
                    toastGroupWriteError(error, t('toasts:group.updateError'));
                },
            )
            .finally(() => setIsOwnUpdatePending(false));
    };

    const isSimplifyDebtsDisabled =
        !isGroupOwner || !isSimplifyDebtsSupported || isGroupUpdatePending || isGroupUpdateBlocked;
    let simplifyDebtsNote: string | null = null;

    if (!isSimplifyDebtsSupported) {
        simplifyDebtsNote = t('group:page.settings.simplifyDebtsUnsupported');
    } else if (!isGroupOwner) {
        simplifyDebtsNote = t('group:page.settings.simplifyDebtsOwnerOnly');
    } else if (isGroupUpdateBlocked) {
        // KB NET-006: the disabled switch says why.
        simplifyDebtsNote = t('common:outbox.onlineRequired');
    }

    return (
        <ListRow
            as="label"
            titleWeight="regular"
            title={t('group:page.settings.simplifyDebtsTitle')}
            description={
                <Flex as="span" direction="column">
                    {t('group:page.settings.simplifyDebtsSubtitle')}
                    {simplifyDebtsNote ? (
                        <Text
                            as="span"
                            size="1"
                            color={
                                isSimplifyDebtsSupported ? PROP_COLOR.neutral : PROP_COLOR.warning
                            }
                        >
                            {simplifyDebtsNote}
                        </Text>
                    ) : null}
                    {isUpdatingShown ? (
                        <Flex as="span" align="center" gap="1" role="status">
                            <Spinner size="1" aria-hidden="true" />
                            <Text as="span" size="1">
                                {t('group:page.settings.simplifyDebtsUpdating')}
                            </Text>
                        </Flex>
                    ) : null}
                </Flex>
            }
            trailing={
                <RowSwitch
                    checked={isSimplifyDebtsEnabled}
                    disabled={isSimplifyDebtsDisabled}
                    onCheckedChange={onSimplifyDebtsChange}
                />
            }
        />
    );
};

export { GroupSimplifyDebtsRow };
