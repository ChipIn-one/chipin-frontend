import { render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';

import { Button } from 'basics/buttons';

import { OnboardingCard } from './OnboardingCard';

const TITLE = 'Split costs with friends';
const CREATE = 'Create group';
const INVITE_FRIEND = 'Invite a friend';
const INVITE_PEOPLE = 'Invite people';

describe('DSH-008 DSH-017 OnboardingCard', () => {
    test('renders the hidden art, the named section, the tagline in English and the actions', () => {
        const { container } = render(
            <OnboardingCard
                surface="dashboard"
                art={<svg data-testid="scene" />}
                eyebrow="Next step"
                title={TITLE}
                titleAs="h1"
                body="Body"
                tagline="Chip in, win-win"
                note="We'll let you know"
                primaryAction={
                    <Button variant="primary" fullWidth>
                        {CREATE}
                    </Button>
                }
                secondaryAction={
                    <Button variant="tertiary" fullWidth>
                        {INVITE_FRIEND}
                    </Button>
                }
            />,
        );

        expect(screen.getByTestId('scene').parentElement?.getAttribute('aria-hidden')).toBe('true');
        expect(screen.getByRole('region', { name: TITLE })).toBeTruthy();
        expect(screen.getByRole('heading', { level: 1, name: TITLE })).toBeTruthy();
        expect(screen.getByText('Chip in, win-win').getAttribute('lang')).toBe('en');
        expect(screen.getByText('Next step')).toBeTruthy();
        expect(container.querySelectorAll('[data-onboarding-actions] button')).toHaveLength(2);
    });

    test('focuses nothing on mount (no auto-opened keyboard)', () => {
        render(
            <OnboardingCard
                surface="group"
                art={<svg />}
                title={TITLE}
                body="Body"
                primaryAction={<Button variant="primary">{INVITE_PEOPLE}</Button>}
            />,
        );

        expect(document.activeElement).toBe(document.body);
    });
});
