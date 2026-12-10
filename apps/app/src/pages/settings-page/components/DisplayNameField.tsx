import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { TextField } from 'basics/field';

const DISPLAY_NAME_MAX_LENGTH = 64;

interface Props {
    initialValue: string;
    isLoading: boolean;
    label: ReactNode;
    hint: ReactNode;
    onCommit: (displayName: string) => void;
}

/**
 * The display name, saved on blur when it is not blank (no page-level save). The phone Profile
 * section and the desktop Profile card (#1235) both show it.
 */
const DisplayNameField = ({ initialValue, isLoading, label, hint, onCommit }: Props) => {
    const { t } = useTranslation('settings');
    const [value, setValue] = useState(initialValue);
    const isValid = value.trim().length > 0;

    return (
        <TextField
            label={label}
            hint={hint}
            value={value}
            required
            maxLength={DISPLAY_NAME_MAX_LENGTH}
            placeholder={t('account.displayNamePlaceholder')}
            disabled={isLoading}
            error={isValid ? undefined : t('account.displayNameRequired')}
            onChange={event => setValue(event.target.value)}
            onBlur={() => {
                if (isValid) {
                    onCommit(value);
                }
            }}
        />
    );
};

export { DisplayNameField };
