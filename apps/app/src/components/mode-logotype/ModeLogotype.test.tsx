import { Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { PROJECT_NAME } from 'constants/chipin';

import { ModeLogotype } from './ModeLogotype';

import 'i18n/index';

vi.mock('@chipin/tokens/assets/logo-small.svg?react', () => ({
    default: (props: { className?: string }) => <svg data-testid="logo-mark" {...props} />,
}));

const renderLogotype = (isSoloMode: boolean, isModeBadgeVisible?: boolean) =>
    render(
        <Theme>
            <ModeLogotype isSoloMode={isSoloMode} isModeBadgeVisible={isModeBadgeVisible} />
        </Theme>,
    );

test.each([
    { isSoloMode: false, mode: 'Group' },
    { isSoloMode: true, mode: 'Solo' },
])('shows the mark, the ChipIn wordmark and the $mode badge', ({ isSoloMode, mode }) => {
    renderLogotype(isSoloMode);

    expect(screen.getByTestId('logo-mark').getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByText('Chip').textContent).toBe('ChipIn');
    expect(screen.getByText('In').tagName).toBe('SPAN');
    expect(screen.getByText(mode)).toBeTruthy();
});

// The wordmark spells the product name; only the casing differs ("ChipIn" vs PROJECT_NAME "Chipin").
test('the wordmark is PROJECT_NAME, case-insensitively', () => {
    renderLogotype(false);

    expect(screen.getByText('Chip').textContent?.toLowerCase()).toBe(PROJECT_NAME.toLowerCase());
});

// #1037: the lockup replaces the #971 rule "below `sm` only the name hides": the mark is never
// shown alone, so neither the wordmark nor the badge hides at any width.
test('shows the wordmark and the badge at every width', () => {
    renderLogotype(false);

    expect(screen.getByText('Chip').closest('.rt-r-display-none')).toBeNull();
    expect(screen.getByText('Group').closest('.rt-r-display-none')).toBeNull();
});

test('the mark keeps its brand colours in both modes: no mode attribute on the mark', () => {
    renderLogotype(true);

    expect(screen.getByTestId('logo-mark').getAttribute('data-mode')).toBeNull();
    expect(screen.getByTestId('logo-mark').getAttribute('class')).toBeTruthy();
});

test('hides the badge when asked, the lockup stays', () => {
    renderLogotype(false, false);

    expect(screen.getByText('Chip').textContent).toBe('ChipIn');
    expect(screen.queryByText('Group')).toBeNull();
});
