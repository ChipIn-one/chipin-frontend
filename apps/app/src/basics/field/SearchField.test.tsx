import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { i18n } from 'i18n';

import { SearchField } from './SearchField';

const Search = ({ onClear }: { onClear?: () => void }) => {
    const [value, setValue] = useState('');

    return (
        <SearchField
            label="Search friends"
            placeholder="Search"
            value={value}
            onValueChange={setValue}
            onClear={onClear}
        />
    );
};

test('#1009 is named by its label and shows the clear button only with text', async () => {
    const user = userEvent.setup();
    render(<Search />);

    const input = screen.getByRole('textbox', { name: 'Search friends' });
    const clearName = i18n.t('common:field.clearSearch');
    expect(input.parentElement?.getAttribute('data-shape')).toBe('pill');
    expect(screen.queryByRole('button', { name: clearName })).toBeNull();

    await user.type(input, 'Sam');

    expect(screen.getByRole('button', { name: clearName })).toBeTruthy();
});

test('#1009 clear empties the box, keeps the focus in it and reports it', async () => {
    const user = userEvent.setup();
    const onClear = vi.fn();
    render(<Search onClear={onClear} />);

    const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Search friends' });
    await user.type(input, 'Sam');
    await user.click(screen.getByRole('button', { name: i18n.t('common:field.clearSearch') }));

    expect(input.value).toBe('');
    expect(document.activeElement).toBe(input);
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: i18n.t('common:field.clearSearch') })).toBeNull();
});

test('#1009 a caller can rename the clear button', () => {
    render(
        <SearchField
            label="Search groups"
            value="Lisbon"
            onValueChange={() => undefined}
            clearLabel="Clear group search"
        />,
    );

    expect(screen.getByRole('button', { name: 'Clear group search' })).toBeTruthy();
});
