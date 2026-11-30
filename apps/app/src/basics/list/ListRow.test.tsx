import { Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { expect, test, vi } from 'vitest';

import { List, ListRow, ListRowSkeleton, RowAmount, RowValue } from './index';

import listStyles from './List.module.css';
import styles from './ListRow.module.css';
import partStyles from './RowParts.module.css';

const OWNER = 'Owner';
const USD = 'USD';

const renderInTheme = (ui: React.ReactElement) =>
    render(<MemoryRouter>{ui}</MemoryRouter>, { wrapper: Theme });

test('a one-line row is single height, a row with a secondary line is double', () => {
    renderInTheme(
        <List>
            <ListRow title="Language" />
            <ListRow title="Weekly summary" description="Every Monday" />
        </List>,
    );

    const single = screen.getByText('Language').closest(`.${styles.row}`);
    const double = screen.getByText('Weekly summary').closest(`.${styles.row}`);

    expect(single?.classList.contains(styles.double ?? '')).toBe(false);
    expect(double?.classList.contains(styles.double ?? '')).toBe(true);
    expect(single?.tagName).toBe('DIV');
    expect(single?.classList.contains(styles.interactive ?? '')).toBe(false);
});

test('renders a button row that runs its handler and a disabled one that does not', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const onDisabledClick = vi.fn();

    renderInTheme(
        <List>
            <ListRow as="button" title="Copy link" onClick={onClick} />
            <ListRow as="button" title="Show QR" isDisabled onClick={onDisabledClick} />
        </List>,
    );

    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    await user.click(screen.getByRole('button', { name: 'Show QR' }));

    expect(onClick).toHaveBeenCalledOnce();
    expect(onDisabledClick).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Show QR' })).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Copy link' }).getAttribute('type')).toBe('button');
});

test('renders a router link and an external link', () => {
    renderInTheme(
        <List>
            <ListRow as="link" to="/settings" title="Settings" />
            <ListRow as="a" href="https://example.com" title="Help" />
            <ListRow as="link" to="/gone" title="Gone" isDisabled />
        </List>,
    );

    expect(screen.getByRole('link', { name: 'Settings' }).getAttribute('href')).toBe('/settings');
    expect(screen.getByRole('link', { name: 'Help' }).getAttribute('href')).toBe(
        'https://example.com',
    );
    const disabled = screen.getByRole('link', { name: 'Gone' });
    expect(disabled.getAttribute('aria-disabled')).toBe('true');
    expect(disabled.getAttribute('tabindex')).toBe('-1');
});

test('a selected row gets the selected state and a trailing check', () => {
    renderInTheme(
        <List>
            <ListRow as="button" title="Equally" isSelected aria-pressed />
        </List>,
    );

    const row = screen.getByRole('button', { name: 'Equally' });

    expect(row.hasAttribute('data-selected')).toBe(true);
    expect(row.querySelector(`.${styles.check}`)).not.toBeNull();
});

test('shows leading, title addon and trailing value with a chevron', () => {
    renderInTheme(
        <List dividerInset="leading">
            <ListRow
                leading={<span data-testid="avatar" />}
                title="Sam"
                titleAddon={<span>{OWNER}</span>}
                trailing={<RowValue hasChevron>{USD}</RowValue>}
            />
        </List>,
    );

    expect(screen.getByTestId('avatar')).toBeTruthy();
    expect(screen.getByText('Owner')).toBeTruthy();
    expect(screen.getByText('USD')).toBeTruthy();
    expect(
        screen
            .getByText('Sam')
            .closest(`.${listStyles.list}`)
            ?.classList.contains(listStyles.leadingInset ?? ''),
    ).toBe(true);
});

test('a trailing amount carries its words and its tone', () => {
    renderInTheme(
        <ListRow
            title="Jordan"
            trailing={<RowAmount amount="25 USD" word="owes you" tone="owed" />}
        />,
    );

    const amount = screen.getByText('25 USD').parentElement;

    expect(screen.getByText('owes you')).toBeTruthy();
    expect(amount?.getAttribute('data-tone')).toBe('owed');
    expect(amount?.classList.contains(partStyles.owed ?? '')).toBe(true);
});

test('the skeleton row is hidden from assistive technology', () => {
    const { container } = renderInTheme(<ListRowSkeleton />);

    expect(container.querySelector('[data-skeleton]')?.getAttribute('aria-hidden')).toBe('true');
});

test('the secondary line is a block container, so it can hold block content', () => {
    renderInTheme(
        <ListRow
            title="Sam"
            description={
                <div data-testid="summary">
                    <p>{OWNER}</p>
                </div>
            }
        />,
    );

    const description = screen.getByTestId('summary').parentElement;

    expect(description?.tagName).toBe('DIV');
    expect(description?.classList.contains(styles.description ?? '')).toBe(true);
});
