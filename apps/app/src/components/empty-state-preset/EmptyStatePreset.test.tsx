import { render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';

import { Button } from 'basics/buttons';

import { EmptyStatePreset, type EmptyStatePresetProps } from './EmptyStatePreset';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

const SHOW_ALL = 'Show all';
const ACTION_LABEL = 'Act';
const ACTION = <Button variant="secondary">{ACTION_LABEL}</Button>;

const renderPreset = (props: EmptyStatePresetProps) => render(<EmptyStatePreset {...props} />);

describe('DSH-022 EmptyStatePreset', () => {
    test('DSH-006: the groups line says whether the search, the filter or nothing left it empty', () => {
        const action = (
            <Button variant="tertiary" size="sm">
                {SHOW_ALL}
            </Button>
        );
        const { container, rerender } = renderPreset({
            name: 'noMatchingGroups',
            match: 'search',
            action,
        });

        expect(screen.getByText('dashboard:groups.searchEmptyDescription')).toBeTruthy();
        expect(container.querySelector('[data-empty-state="inline"]')).toBeTruthy();
        expect(container.querySelector('svg[data-testid$="-scene"]')).toBeNull();
        expect(screen.getByRole('button', { name: SHOW_ALL })).toBeTruthy();

        rerender(<EmptyStatePreset name="noMatchingGroups" match="filter" action={action} />);

        expect(screen.getByText('dashboard:groups.filterEmptyDescription')).toBeTruthy();
        expect(screen.queryByText('dashboard:groups.searchEmptyDescription')).toBeNull();

        rerender(<EmptyStatePreset name="noMatchingGroups" match="none" />);

        expect(screen.getByText('dashboard:groups.filterEmptyTitle')).toBeTruthy();
        expect(screen.queryByText('dashboard:groups.filterEmptyDescription')).toBeNull();
        expect(screen.queryByRole('button')).toBeNull();
    });

    test('EXP-066: the filtered Activity is one line with Show all', () => {
        const { container } = renderPreset({
            name: 'noFilteredActivity',
            action: (
                <Button variant="tertiary" size="sm">
                    {SHOW_ALL}
                </Button>
            ),
        });

        expect(container.querySelector('[data-empty-state="inline"]')).toBeTruthy();
        expect(screen.getByText('activity:filteredEmptyTitle')).toBeTruthy();
        expect(screen.getByRole('button', { name: SHOW_ALL })).toBeTruthy();
    });

    test('EXP-067: NoDirectFriend is an inline tile without art', () => {
        const { container } = renderPreset({ name: 'noDirectFriend' });

        expect(container.querySelector('[data-empty-state="inline"]')).toBeTruthy();
        expect(container.querySelector('[data-testid="empty-scene"]')).toBeNull();
        expect(container.querySelector('[data-testid="error-scene"]')).toBeNull();
        expect(screen.getByText('group:expenses.modal.directNoFriend.description')).toBeTruthy();
    });

    test('NoDebts sits next to money: inline, no art, no action', () => {
        const { container } = renderPreset({ name: 'noDebts' });

        expect(container.querySelector('[data-empty-state="inline"]')).toBeTruthy();
        expect(container.querySelector('svg[data-testid$="-scene"]')).toBeNull();
        expect(screen.queryByRole('button')).toBeNull();
    });

    test('EXP-065: NoActivity is a hero on the Activity page and a spot on Home, art hidden', () => {
        const { container, rerender } = renderPreset({ name: 'noActivity', size: 'hero' });

        const hero = container.querySelector('[data-size="hero"]');
        expect(hero?.getAttribute('aria-hidden')).toBe('true');
        expect(hero?.querySelector('[data-scene-variant="hero"]')).toBeTruthy();
        // The hero file draws the drifting bars (the leaning pills of the mark).
        expect(hero?.innerHTML).toContain('skewX');

        rerender(<EmptyStatePreset name="noActivity" size="spot" />);

        const spot = container.querySelector('[data-size="spot"]');
        expect(spot?.getAttribute('aria-hidden')).toBe('true');
        // A spot under 160 px wide is plain: no drifting bars.
        expect(spot?.querySelector('[data-scene-variant="spot"]')).toBeTruthy();
        expect(spot?.innerHTML).not.toContain('skewX');
    });

    test('offline and load error use the hidden Error scene; load error has one Retry', () => {
        const onRetry = vi.fn();
        const { container, rerender } = renderPreset({ name: 'offline' });

        expect(container.querySelector('[data-testid="error-scene"]')).toBeTruthy();
        expect(screen.queryByRole('button')).toBeNull();

        rerender(
            <EmptyStatePreset
                name="loadError"
                title="Failed"
                description="Again"
                onRetry={onRetry}
            />,
        );

        screen.getByRole('button', { name: 'activity:retryAction' }).click();
        expect(onRetry).toHaveBeenCalledTimes(1);
        expect(container.querySelector('[data-testid="error-scene"]')).toBeTruthy();
    });

    // Each preset renders exactly the one action it is given (or its own Retry), and the
    // no-action presets render none: a preset that adds or drops a button fails here.
    test.each<{ props: EmptyStatePresetProps; buttons: string[] }>([
        { props: { name: 'noGroups', action: ACTION }, buttons: [ACTION_LABEL] },
        {
            props: { name: 'noMatchingGroups', match: 'filter', action: ACTION },
            buttons: [ACTION_LABEL],
        },
        { props: { name: 'noActivity', size: 'hero', action: ACTION }, buttons: [ACTION_LABEL] },
        { props: { name: 'noFilteredActivity', action: ACTION }, buttons: [ACTION_LABEL] },
        { props: { name: 'noGroupExpenses', action: ACTION }, buttons: [ACTION_LABEL] },
        { props: { name: 'noGroupMembers', action: ACTION }, buttons: [ACTION_LABEL] },
        { props: { name: 'noDebts' }, buttons: [] },
        { props: { name: 'noDirectFriend' }, buttons: [] },
        { props: { name: 'noUpdates' }, buttons: [] },
        { props: { name: 'offline', inline: true }, buttons: [] },
        {
            props: { name: 'loadError', title: 'Failed', description: 'Again', onRetry: () => {} },
            buttons: ['activity:retryAction'],
        },
        {
            props: { name: 'soloInDevelopment', section: 'summary', action: ACTION },
            buttons: [ACTION_LABEL],
        },
        {
            props: { name: 'soloInDevelopment', section: 'activity', action: ACTION },
            buttons: [ACTION_LABEL],
        },
    ])('DSH-022: the $props.name preset has exactly its one action', ({ props, buttons }) => {
        renderPreset(props);

        expect(screen.queryAllByRole('button').map(button => button.textContent)).toEqual(buttons);
    });
});
