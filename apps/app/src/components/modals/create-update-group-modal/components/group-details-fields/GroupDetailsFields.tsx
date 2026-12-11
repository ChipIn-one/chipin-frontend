import { useTranslation } from 'react-i18next';

import { GROUP_DESCRIPTION_MAX_LENGTH, GROUP_NAME_MAX_LENGTH } from 'constants/groupFields';

import { TextArea, TextField } from 'basics/field';

/** The optional description (Edit group); New group has none (#1289, o1180 board c). */
interface DescriptionProps {
    value: string;
    onChange: (description: string) => void;
}

interface Props {
    /** Shown only when given: Edit group passes it, New group does not. */
    description?: DescriptionProps;
    isSaving: boolean;
    name: string;
    /** The name hint; defaults to the generic one (a picked group type sets its own, #1067). */
    namePlaceholder?: string;
    /** The helper under the name (New group: "Everyone in the group sees this", #1180). */
    nameHint?: string;
    /** The id of the name input (New group scrolls it into view after a blocked press, #1025). */
    nameId?: string;
    /**
     * Overrides the name error timing (#1025): New group shows it after the name's blur or a press
     * of its dimmed primary, and hides its bar hint then.
     */
    isNameErrorVisible?: boolean;
    onNameBlur?: () => void;
    onNameChange: (name: string) => void;
}

/** The group name and, in Edit group, the optional description on the Field family (#1009). */
const GroupDetailsFields = ({
    description,
    isSaving,
    name,
    namePlaceholder,
    nameHint,
    nameId,
    isNameErrorVisible,
    onNameBlur,
    onNameChange,
}: Props) => {
    const { t } = useTranslation('group');

    return (
        <>
            <TextField
                id={nameId}
                label={t('common:fields.groupName')}
                value={name}
                maxLength={GROUP_NAME_MAX_LENGTH}
                hint={nameHint}
                required
                // The native maxLength stops typing past the limit, so the failing check a user
                // can reach is the empty name; it shows after blur (#1025).
                error={name.trim() ? undefined : t('modal.fields.nameRequired')}
                isErrorVisible={isNameErrorVisible}
                placeholder={namePlaceholder ?? t('modal.fields.namePlaceholder')}
                disabled={isSaving}
                onChange={event => onNameChange(event.target.value)}
                onBlur={onNameBlur}
            />

            {description && (
                <TextArea
                    label={t('common:fields.description')}
                    hint={t('modal.fields.descriptionOptional')}
                    value={description.value}
                    maxLength={GROUP_DESCRIPTION_MAX_LENGTH}
                    placeholder={t('modal.fields.descriptionPlaceholder')}
                    disabled={isSaving}
                    onChange={event => description.onChange(event.target.value)}
                />
            )}
        </>
    );
};

export { GroupDetailsFields };
