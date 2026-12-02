import mainMaster from '@chipin/tokens/assets/logo.svg?raw';
import { Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { PROJECT_NAME } from 'constants/chipin';

import siteLogo from '../../../../site/src/components/Logo.astro?raw';
import siteHeader from '../../../../site/src/components/SiteHeader.astro?raw';

import { ModeLogotype } from './ModeLogotype';
import lockupSource from './ModeLogotype.tsx?raw';

import 'i18n/index';

// #1040: only the main master is mocked. If the lockup imported `logo-small.svg?react` again, that
// import would stay unmocked (svgr renders the real file) and no `logo-mark` would render.
vi.mock('@chipin/tokens/assets/logo.svg?react', () => ({
    default: (props: { className?: string; width?: number; height?: number }) => (
        <svg data-testid="logo-mark" data-master="logo.svg" {...props} />
    ),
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

// #1040: one logo on chipin.one and app.chipin.one: the main master at the site header size.
test('the lockup draws the main master logo.svg, not the small master', () => {
    renderLogotype(false);

    expect(screen.getByTestId('logo-mark').getAttribute('data-master')).toBe('logo.svg');
    expect(lockupSource).toContain("from '@chipin/tokens/assets/logo.svg?react'");
    expect(lockupSource).not.toContain('logo-small.svg');
});

// #217: the site header draws the mark inline (Logo.astro, so its colours follow the field tone),
// 40 px on the phone header; its main mark keeps the paths of the logo.svg master.
test('the mark is 40 px, the size of the site phone header mark', () => {
    renderLogotype(false);

    expect(siteHeader).toMatch(/<Logo[^>]*\bsize=\{40\}/);
    const paths = [...mainMaster.matchAll(/<path\b[^>]*\bd="([^"]+)"/g)].map(match => match[1]);
    const skew = /<g\b[^>]*\btransform="([^"]+)"/.exec(mainMaster)?.[1];

    expect(paths).toHaveLength(3);
    expect(siteLogo).toContain(`transform="${skew}"`);
    for (const d of paths) {
        expect(siteLogo).toContain(`d="${d}"`);
    }
    expect(screen.getByTestId('logo-mark').getAttribute('width')).toBe('40');
    expect(screen.getByTestId('logo-mark').getAttribute('height')).toBe('40');
});

// logo.svg fills through these custom properties; ModeLogotype.module.css sets them from
// --cp-brand-mark-green and --cp-brand-mark-gold, so the gold follows the theme.
test('the main master takes its colours from the logo custom properties', () => {
    expect(mainMaster).toContain('fill="var(--logo-primary-color, #009C4F)"');
    expect(mainMaster).toContain('fill="var(--logo-secondary-color, #B88300)"');
});

test('hides the badge when asked, the lockup stays', () => {
    renderLogotype(false, false);

    expect(screen.getByText('Chip').textContent).toBe('ChipIn');
    expect(screen.queryByText('Group')).toBeNull();
});
