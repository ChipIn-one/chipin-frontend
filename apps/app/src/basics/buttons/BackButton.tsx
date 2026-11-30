import { ChevronLeftIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { IconButton, type IconButtonVariant } from './IconButton';

interface Props {
    /** ghost (default, top-left of a screen); on-media over a cover photo. */
    variant?: Extract<IconButtonVariant, 'ghost' | 'on-media'>;
}

/** Goes back in history: a ghost `IconButton` top-left (#1035). */
const BackButton = ({ variant = 'ghost' }: Props) => {
    const { t } = useTranslation('common');
    const navigate = useNavigate();

    return (
        <IconButton
            variant={variant}
            aria-label={t('buttons.back')}
            onClick={() => void navigate(-1)}
        >
            <ChevronLeftIcon />
        </IconButton>
    );
};

export { BackButton };
