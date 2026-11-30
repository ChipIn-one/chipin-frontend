import { Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';

import { List, ListRow, ListSection, SectionHeader } from './index';

import styles from './List.module.css';

const TOTAL = '160 USD';

test('the list draws dividers from 16 by default and from 68 after a leading', () => {
    const { container } = render(
        <>
            <List data-testid="plain">
                <ListRow title="A" />
            </List>
            <List data-testid="avatars" dividerInset="leading">
                <ListRow title="B" />
            </List>
        </>,
        { wrapper: Theme },
    );

    expect(screen.getByTestId('plain').classList.contains(styles.list ?? '')).toBe(true);
    expect(screen.getByTestId('plain').classList.contains(styles.leadingInset ?? '')).toBe(false);
    expect(screen.getByTestId('avatars').classList.contains(styles.leadingInset ?? '')).toBe(true);
    expect(container.querySelectorAll(`.${styles.list}`)).toHaveLength(2);
});

test('the section header shows its title as a heading, an action and a total', () => {
    render(
        <ListSection aria-labelledby="groups-title">
            <SectionHeader
                id="groups-title"
                title="Groups"
                action={<button type="button" aria-label="New group" />}
                total={<span>{TOTAL}</span>}
            />
            <List>
                <ListRow title="Lisbon trip" />
            </List>
        </ListSection>,
        { wrapper: Theme },
    );

    expect(screen.getByRole('heading', { level: 3, name: 'Groups' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'New group' })).toBeTruthy();
    expect(screen.getByText('160 USD').closest(`.${styles.total}`)).not.toBeNull();
    expect(screen.getByRole('region', { name: 'Groups' })).toBeTruthy();
});
