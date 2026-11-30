import { useState } from 'react';
import { Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';

import { List, ListRow, RowCheckbox, RowRadio, RowSwitch } from './index';

const SwitchRow = ({ isDisabled = false }: { isDisabled?: boolean }) => {
    const [checked, setChecked] = useState(false);

    return (
        <ListRow
            as="label"
            title="Weekly summary"
            description="Every Monday"
            isDisabled={isDisabled}
            trailing={<RowSwitch checked={checked} onCheckedChange={setChecked} />}
        />
    );
};

test('a switch row toggles when the row is clicked and is named by its title', async () => {
    const user = userEvent.setup();
    render(<SwitchRow />, { wrapper: Theme });

    const control = screen.getByRole('switch', { name: 'Weekly summary' });
    expect(control.getAttribute('aria-checked')).toBe('false');
    expect(control.getAttribute('aria-describedby')).toBe(
        screen.getByText('Every Monday').getAttribute('id'),
    );

    await user.click(screen.getByText('Every Monday'));

    expect(control.getAttribute('aria-checked')).toBe('true');
    expect(control).toHaveProperty('checked', true);
});

test('a disabled row disables its control', async () => {
    const user = userEvent.setup();
    render(<SwitchRow isDisabled />, { wrapper: Theme });

    const control = screen.getByRole('switch', { name: 'Weekly summary' });
    await user.click(screen.getByText('Weekly summary'));

    expect(control).toHaveProperty('disabled', true);
    expect(control).toHaveProperty('checked', false);
});

test('a checkbox row toggles from the row and with the keyboard', async () => {
    const user = userEvent.setup();
    const CheckboxRow = () => {
        const [checked, setChecked] = useState(true);

        return (
            <ListRow
                as="label"
                title="Alex"
                trailing={<RowCheckbox checked={checked} onCheckedChange={setChecked} />}
            />
        );
    };
    render(<CheckboxRow />, { wrapper: Theme });

    const control = screen.getByRole('checkbox', { name: 'Alex' });
    await user.click(screen.getByText('Alex'));
    expect(control).toHaveProperty('checked', false);

    control.focus();
    await user.keyboard(' ');
    expect(control).toHaveProperty('checked', true);
});

test('radio rows form one group and pick the clicked row', async () => {
    const user = userEvent.setup();
    const RadioRows = () => {
        const [value, setValue] = useState('equal');

        return (
            <List role="radiogroup" aria-label="Split">
                {['equal', 'exact'].map(option => (
                    <ListRow
                        key={option}
                        as="label"
                        title={option}
                        isSelected={value === option}
                        trailing={
                            <RowRadio
                                name="split"
                                value={option}
                                checked={value === option}
                                onChecked={setValue}
                            />
                        }
                    />
                ))}
            </List>
        );
    };
    render(<RadioRows />, { wrapper: Theme });

    await user.click(screen.getByText('exact'));

    expect(screen.getByRole('radio', { name: 'exact' })).toHaveProperty('checked', true);
    expect(screen.getByRole('radio', { name: 'equal' })).toHaveProperty('checked', false);
});

test('a solo switch carries the solo tone; the default is the accent', () => {
    render(
        <List>
            <ListRow
                as="label"
                title="Solo Mode by default"
                trailing={<RowSwitch checked tone="solo" />}
            />
            <ListRow as="label" title="Simplify debts" trailing={<RowSwitch checked={false} />} />
        </List>,
        { wrapper: Theme },
    );

    const solo = screen.getByRole('switch', { name: 'Solo Mode by default' });
    const accent = screen.getByRole('switch', { name: 'Simplify debts' });

    expect(solo.nextElementSibling?.getAttribute('data-tone')).toBe('solo');
    expect(accent.nextElementSibling?.getAttribute('data-tone')).toBe('accent');
});
