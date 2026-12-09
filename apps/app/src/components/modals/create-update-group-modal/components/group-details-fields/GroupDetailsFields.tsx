import { useState } from 'react';
import { ChevronDownIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from 'basics/buttons';
import { TextArea, TextField } from 'basics/field';

import { GROUP_NAME_MAX_LENGTH } from '../../internal/constants';

import styles from './GroupDetailsFields.module.css';

const DESCRIPTION_FIELD_ID = 'group-description-field';
const DESCRIPTION_MAX_LENGTH = 160;

interface Props {
    description: string;
    isDescriptionCollapsible?: boolean;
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
    onDescriptionChange: (description: string) => void;
    onNameChange: (name: string) => void;
}

/** The group name and the optional description on the Field family (#1009). */
const GroupDetailsFields = ({
    description,
    isDescriptionCollapsible = false,
    isSaving,
    name,
    namePlaceholder,
    nameHint,
    nameId,
    isNameErrorVisible,
    onNameBlur,
    onDescriptionChange,
    onNameChange,
}: Props) => {
    const { t } = useTranslation('group');
    const [isDescriptionExpanded, setIsDescriptionExpanded] = useState(false);
    const isDescriptionVisible = !isDescriptionCollapsible || isDescriptionExpanded;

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

            <div className={styles.description}>
                {isDescriptionCollapsible && (
                    <Button
                        className={styles.descriptionToggle}
                        variant="secondary"
                        size="sm"
                        leadingIcon={
                            <span
                                className={styles.descriptionToggleIcon}
                                data-expanded={isDescriptionExpanded}
                            >
                                <ChevronDownIcon aria-hidden />
                            </span>
                        }
                        disabled={isSaving}
                        aria-expanded={isDescriptionExpanded}
                        aria-controls={DESCRIPTION_FIELD_ID}
                        onClick={() => setIsDescriptionExpanded(!isDescriptionExpanded)}
                    >
                        {t('modal.fields.addDescription')}
                    </Button>
                )}

                {isDescriptionVisible && (
                    <div id={DESCRIPTION_FIELD_ID}>
                        <TextArea
                            label={t('common:fields.description')}
                            hint={t('modal.fields.descriptionOptional')}
                            value={description}
                            maxLength={DESCRIPTION_MAX_LENGTH}
                            placeholder={t('modal.fields.descriptionPlaceholder')}
                            disabled={isSaving}
                            onChange={event => onDescriptionChange(event.target.value)}
                        />
                    </div>
                )}
            </div>
        </>
    );
};

export { GroupDetailsFields };
