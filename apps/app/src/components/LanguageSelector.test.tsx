import { Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { i18n } from 'i18n';

import { LanguageSelector } from './LanguageSelector';

test('#1014 the language picker opens the Combobox and a pick calls onChange', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
        <Theme>
            <LanguageSelector value="en" onChange={onChange} />
        </Theme>,
    );

    await user.click(
        screen.getByRole('button', { name: new RegExp(i18n.t('common:fields.interfaceLanguage')) }),
    );
    // Two languages: no Recent section.
    expect(screen.queryByRole('group')).toBeNull();
    const russian = screen.getByRole('option', { name: i18n.t('settings:language.options.ru') });
    expect(russian.getAttribute('lang')).toBe('ru');

    await user.click(russian);

    expect(onChange).toHaveBeenCalledWith('ru');
});
