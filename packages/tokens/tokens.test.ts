// Sync checks of the hand-written tokens (spec 05 "Checks" 1-3, D31: no generator, no tokens:check).
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

import {
    AVATAR_COLORS,
    BRAND_BANNER_COLORS,
    BRAND_COLORS,
    BRAND_MARK_COLORS,
    BREAKPOINTS,
    CATEGORY_PALETTE,
    COMPONENT_SCALES,
    CSS_TYPE_ROLES,
    ICON_SIZE,
    PROP_COLOR,
    RADIX_PALETTES,
    RADIX_THEME,
    ROLE_SCALES,
    TYPE_ROLES,
} from './src/theme';

const PACKAGE_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(PACKAGE_DIR, '../..');
const APP_SRC = join(REPO_ROOT, 'apps/app/src');
const SITE_SRC = join(REPO_ROOT, 'apps/site/src');
const CATEGORY_UI = join(APP_SRC, 'constants/category-ui.ts');
const SHELL_CONSTANTS = join(APP_SRC, 'components/nav-bars/constants.ts');
// The scale files are in `@radix-ui/themes/tokens/colors`; gray.css locates the directory.
const RADIX_COLORS_DIR = dirname(
    createRequire(import.meta.url).resolve('@radix-ui/themes/tokens/colors/gray.css'),
);
const ALL_RADIX_SCALES = readdirSync(RADIX_COLORS_DIR)
    .filter(file => file.endsWith('.css'))
    .map(file => file.slice(0, -'.css'.length));

const read = (path: string): string => readFileSync(path, 'utf8');
const TOKENS_CSS = read(join(PACKAGE_DIR, 'tokens.css'));
const RADIX_COLORS_CSS = read(join(PACKAGE_DIR, 'src/radix-colors.css'));
const scaleCss = (scale: string): string => read(join(RADIX_COLORS_DIR, `${scale}.css`));

const ASSETS_DIR = join(PACKAGE_DIR, 'assets');
const LITERAL_EXCEPTIONS = [
    '--cp-brand-loader',
    '--cp-brand-mark-green',
    '--cp-brand-mark-gold',
    '--cp-media-on',
    '--cp-media-scrim',
];
// The rgba() shadows and scrim of #1034 (D23 exception, D37): the light olive-black
// elevation-2 in the main blocks; the black dark shadows and scrim only in the dark block.
const MAIN_RGBA_EXCEPTIONS = ['--cp-elevation-2'];
const DARK_RGBA_EXCEPTIONS = [
    '--cp-elevation-1',
    '--cp-elevation-2',
    '--cp-elevation-3',
    '--cp-fill-scrim',
];
/** The selector list of the dark override block and the only tokens it may override. */
const DARK_SELECTORS = '.dark, .dark-theme';
const DARK_OVERRIDES = [
    '--cp-brand-mark-gold',
    '--cp-elevation-1',
    '--cp-elevation-2',
    '--cp-elevation-3',
    '--cp-fill-scrim',
    '--cp-surface-page',
    '--cp-surface-card',
    '--cp-border-control',
    '--cp-focus-ring',
    '--cp-accent-solid',
    '--cp-accent-solid-hover',
    '--cp-accent-solid-pressed',
    '--cp-accent-on-solid',
    '--cp-status-danger-solid',
    '--cp-status-danger-solid-hover',
    '--cp-status-danger-solid-pressed',
    '--cp-status-danger-on-solid',
    '--cp-accent-text',
    '--cp-status-success-text',
    '--cp-status-warning-text',
    '--cp-status-info-text',
    '--cp-status-danger-text',
    '--cp-debt-owed',
    '--cp-debt-owing',
    '--cp-status-success-badge-text',
    '--cp-status-danger-badge-text',
    '--cp-status-warning-badge-text',
    '--cp-status-info-badge-text',
    ...AVATAR_COLORS.map(color => `--cp-avatar-${color}-text`),
    // #1059: the mascot art keeps its daylight look in dark.
    '--cp-illus-line',
    '--cp-illus-face',
    '--cp-illus-friend',
    '--cp-illus-tongue',
];
const HEX_LITERAL = /^#[0-9a-f]{6}$/i;
const COLOR_LITERAL = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklch|oklab|color)\(/i;
// Only `rgba(r, g, b, a)` literals, no other color syntax, in the rgba exceptions.
const RGBA = /rgba\((\d+), (\d+), (\d+), ([\d.]+)\)/g;
// Tokens that are not colors; every other `--cp-*` is a color role.
const NON_COLOR =
    /^--cp-(?:(?:space|radius|font|line-height|type|width|icon|shadow|elevation|z|duration|easing|opacity)-|gutter$|touch-target$|(?:control|row|bar)-height|fab-size$|grabber-(?:width|height)$|focus-ring-(?:width|offset|offset-inset)$)/;
// The component block holds only these tokens (one component each); the roles block none.
const COMPONENT_TOKEN =
    /^--cp-(?:invite-glow$|subevents-divider$|nav-highlight|nav-surface$|avatar-placeholder-|illus-)/;
// A step Radix lacks: a scale step (#1034) or another `--cp-*` token (#1092) darkened with black.
// Opaque steps only: resolveColor does not mix alpha steps (premultiplied).
const MIX_STEP = /^color-mix\(in srgb, var\((--(?:cp-[a-z0-9-]+|([a-z]+)-\d+))\), black (\d+)%\)$/;
// A muted step (#1092): an opaque step at P% (1-99) mixed with olive-11 (its scale is the role's).
const MIX_TWO = /^color-mix\(in srgb, var\((--([a-z]+)-\d+)\) ([1-9]\d?)%, var\(--olive-11\)\)$/;
// A muted step darkened with black (#1151, the dark primary fill); the outer mix may wrap.
const MIX_MUTED_STEP =
    /^color-mix\( ?in srgb, (color-mix\(in srgb, var\(--[a-z]+-\d+\) [1-9]\d?%, var\(--olive-11\)\)), black ([1-9]\d?)% ?\)$/;
// A color role is exactly one scale step, a darkened or muted step, or another `--cp-*` token.
const COLOR_ROLE_VALUE = /^var\(--(?:cp-[a-z0-9-]+|[a-z]+-a?\d+)\)$/;
const isColorRoleValue = (value: string): boolean =>
    COLOR_ROLE_VALUE.test(value) ||
    MIX_STEP.test(value) ||
    MIX_TWO.test(value) ||
    MIX_MUTED_STEP.test(value);
// The labels on a solid fill are neutral text, not the scale of their role group.
const ON_SOLID = /-on-solid$/;

const stripComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');

const importedScales = (css: string): string[] =>
    [
        ...stripComments(css).matchAll(
            /@import '@radix-ui\/themes\/tokens\/colors\/([a-z]+)\.css';/g,
        ),
    ].map(match => match[1] ?? '');

/** Every `--cp-*` declaration in order, duplicates included (e.g. a later `.dark` override). */
const cpEntries = (css: string): [string, string][] =>
    [...stripComments(css).matchAll(/(--cp-[a-z0-9-]+):\s*([^;]+);/g)].map(match => [
        match[1] ?? '',
        (match[2] ?? '').replace(/\s+/g, ' ').trim(),
    ]);

/** The bodies of the main blocks: the top-level rules whose selector starts with `:root`. */
const mainBlocks = (css: string): string[] =>
    [...stripComments(css).matchAll(/^:root[^{]*\{([^}]*)\}/gm)].map(match => match[1] ?? '');

/** The selector list of each top-level rule (inside a media block: of its rule), in order. */
const topLevelSelectors = (css: string): string[] =>
    [
        ...stripComments(css).matchAll(
            /^(?:@media [^{]*\{\s*([^{]*?)\s*\{|([^\s@}][^{]*?)\s*\{)/gm,
        ),
    ].map(match => (match[1] ?? match[2] ?? '').replace(/\s+/g, ' '));

/** The top-level at-rule preludes and rule selectors in order: `@media (min-width: 768px)`. */
const topLevelHeads = (css: string): string[] =>
    [...stripComments(css).matchAll(/^(@media [^{]*?|[^\s@}][^{]*?)\s*\{/gm)].map(
        match => match[1] ?? '',
    );

/** The declarations of the top-level `.dark, .dark-theme` override block. */
const darkDeclarations = (css: string): Map<string, string> =>
    new Map(
        [...stripComments(css).matchAll(/\}\s*\.dark,\s*\.dark-theme\s*\{([^}]*)\}/g)].flatMap(
            match => cpEntries(match[1] ?? ''),
        ),
    );

/** The declarations of every main block: primitives and roles, then component tokens. */
const mainDeclarations = (css: string): Map<string, string> =>
    new Map(mainBlocks(css).flatMap(cpEntries));

/** The declarations of the first main block (primitives and roles). */
const roleDeclarations = (css: string): Map<string, string> =>
    new Map(cpEntries(mainBlocks(css)[0] ?? ''));

/** The declarations of the second main block (component tokens). */
const componentDeclarations = (css: string): Map<string, string> =>
    new Map(cpEntries(mainBlocks(css)[1] ?? ''));

/** Names declared more than once across the main blocks. */
const duplicateTokens = (css: string): string[] => {
    const names = mainBlocks(css)
        .flatMap(cpEntries)
        .map(([name]) => name);
    return [...new Set(names.filter((name, index) => names.indexOf(name) !== index))];
};

/** Component-block misplacements and component tokens that repeat a role value. */
const blockViolations = (css: string): string[] => {
    const roles = roleDeclarations(css);
    // The avatar roles are indexed by palette, not by meaning: no component token refers to them.
    const roleValues = new Map(
        [...roles]
            .filter(([name]) => !name.startsWith('--cp-avatar-'))
            .map(([name, value]) => [value, name]),
    );
    const violations = [...roles.keys()]
        .filter(name => COMPONENT_TOKEN.test(name))
        .map(name => `${name}: component token in the roles block`);
    for (const [name, value] of componentDeclarations(css)) {
        if (!COMPONENT_TOKEN.test(name)) {
            violations.push(`${name}: not a component token`);
        }
        const role = roleValues.get(value);
        if (role !== undefined) {
            violations.push(`${name}: use var(${role})`);
        }
    }
    return violations;
};

/** The scales referenced by a set of declarations, sorted. */
const referencedScales = (declarations: Map<string, string>): string[] =>
    [
        ...new Set(
            [...declarations.values()].flatMap(value =>
                [...value.matchAll(/var\(--([a-z]+)-a?\d+\)/g)].map(match => match[1] ?? ''),
            ),
        ),
    ].sort();

/** Palette names used in `color` props/fields and `var(--<scale>-N)` (apps/app/src, apps/site/src). */
const paletteLiterals = (source: string): string[] =>
    [
        ...source.matchAll(/[cC]olor\s*[=:]\s*\{?\s*['"]([a-z]+)['"]/g),
        ...source.matchAll(/var\(--([a-z]+)-a?\d+\)/g),
    ]
        .map(match => match[1] ?? '')
        .filter(name => ALL_RADIX_SCALES.includes(name));

const missingPalettes = (sources: string[]): string[] => {
    const used = new Set(sources.flatMap(paletteLiterals));
    return [...used].filter(name => !(RADIX_PALETTES as readonly string[]).includes(name)).sort();
};

/** A reference that is not a step of an imported scale other than gray, or `undefined`. */
const badScaleRef = (ref: string): string | undefined => {
    if (ref.startsWith('--cp-')) {
        return undefined;
    }
    const scale = /^--([a-z]+)-a?\d+$/.exec(ref)?.[1];
    const imported =
        scale !== undefined &&
        scale !== 'gray' &&
        (RADIX_PALETTES as readonly string[]).includes(scale);
    if (!imported) {
        return ref;
    }
    return scaleCss(scale).includes(`${ref}:`) ? undefined : `${ref} (no such step)`;
};

const DARK_BLOCK = /\}\s*\.dark,\s*\.dark-theme\s*\{([^}]*)\}/g;

/** Violations of the reference and literal rules of tokens.css, over every declaration. */

const tokenViolations = (css: string): string[] => {
    const violations: string[] = [];
    const declared = new Set(cpEntries(css).map(([name]) => name));
    const stripped = stripComments(css);
    const entries: [string, string, string[]][] = [
        ...cpEntries(stripped.replace(DARK_BLOCK, '}')).map(
            ([name, value]): [string, string, string[]] => [name, value, MAIN_RGBA_EXCEPTIONS],
        ),
        ...[...stripped.matchAll(DARK_BLOCK)]
            .flatMap(match => cpEntries(match[1] ?? ''))
            .map(([name, value]): [string, string, string[]] => [
                name,
                value,
                DARK_RGBA_EXCEPTIONS,
            ]),
    ];
    for (const [name, value, rgbaExceptions] of entries) {
        for (const [, ref = ''] of value.matchAll(/var\((--[a-z0-9-]+)/g)) {
            const bad =
                ref.startsWith('--cp-') && !declared.has(ref)
                    ? `${ref} (not declared)`
                    : badScaleRef(ref);
            if (bad !== undefined) {
                violations.push(`${name}: ${bad}`);
            }
        }
        if (LITERAL_EXCEPTIONS.includes(name)) {
            if (!HEX_LITERAL.test(value)) {
                violations.push(`${name}: not a hex literal ${value}`);
            }
        } else if (rgbaExceptions.includes(name) && COLOR_LITERAL.test(value)) {
            if (COLOR_LITERAL.test(value.replace(RGBA, ''))) {
                violations.push(`${name}: not an rgba() literal ${value}`);
            }
        } else if (COLOR_LITERAL.test(value)) {
            violations.push(`${name}: literal ${value}`);
        } else if (!NON_COLOR.test(name) && !isColorRoleValue(value)) {
            violations.push(`${name}: not a scale step ${value}`);
        }
    }
    return violations;
};

/**
 * The scale and step of a value: `var(--grass-9)` or its color-mix → `['grass', '--grass-9']`; a
 * muted step is the scale of its first step. A darkened `--cp-*` token resolves through
 * `declarations` (#1092); `seen` holds the tokens already followed, and a token reached twice
 * throws a reference cycle naming them in order (#1129).
 */
const valueScaleStep = (
    value: string,
    declarations: Map<string, string> = new Map(),
    seen: readonly string[] = [],
): [string, string] => {
    const ref = /^var\((--([a-z]+)-a?\d+)\)$/.exec(value) ?? MIX_TWO.exec(value);
    if (ref !== null) {
        return [ref[2] ?? '', ref[1] ?? ''];
    }
    const mutedDark = MIX_MUTED_STEP.exec(value);
    if (mutedDark !== null) {
        return valueScaleStep(mutedDark[1] ?? '', declarations, seen);
    }
    const mix = MIX_STEP.exec(value);
    if (mix?.[2] === undefined && mix?.[1] !== undefined) {
        const path = [...seen, mix[1]];
        if (seen.includes(mix[1])) {
            throw new Error(`token reference cycle: ${path.join(' -> ')}`);
        }
        return valueScaleStep(declarations.get(mix[1]) ?? '', declarations, path);
    }
    return [mix?.[2] ?? '', mix?.[1] ?? ''];
};

/** The scale and step a main-block token references. */
const scaleStep = (css: string, token: string): [string, string] =>
    valueScaleStep(mainDeclarations(css).get(token) ?? '', mainDeclarations(css), [token]);

/** The scales of a token in the main blocks and in the dark block (where it is overridden). */
const tokenScales = (css: string, token: string): string[] => {
    const light = mainDeclarations(css);
    const dark = new Map([...light, ...darkDeclarations(css)]);
    return [
        ...new Set(
            [
                [light.get(token), light],
                [darkDeclarations(css).get(token), dark],
            ]
                .filter((entry): entry is [string, Map<string, string>] => entry[0] !== undefined)
                .map(([value, declarations]) => valueScaleStep(value, declarations, [token])[0]),
        ),
    ];
};

/** The light hex of a step, from the first `:root, .light, .light-theme` block of its scale file. */
const lightHex = (scale: string, step: string): string => {
    if (!ALL_RADIX_SCALES.includes(scale)) {
        return '';
    }
    const lightBlock = /:root, \.light, \.light-theme \{([^}]*)\}/.exec(scaleCss(scale))?.[1] ?? '';
    return new RegExp(`${step}:\\s*(#[0-9a-f]{6});`).exec(lightBlock)?.[1] ?? '';
};

const brandMismatches = (css: string): string[] => {
    const [brandScale, brandStep] = scaleStep(css, '--cp-brand-primary');
    const [surfaceScale, surfaceStep] = scaleStep(css, '--cp-surface-base');
    const mismatches: string[] = [];
    if (brandScale !== RADIX_THEME.accentColor) {
        mismatches.push(`brand scale ${brandScale}`);
    }
    if (lightHex(brandScale, brandStep) !== BRAND_COLORS.themeColor) {
        mismatches.push('themeColor');
    }
    if (surfaceScale !== RADIX_THEME.grayColor) {
        mismatches.push(`surface scale ${surfaceScale}`);
    }
    if (lightHex(surfaceScale, surfaceStep) !== BRAND_COLORS.backgroundColor) {
        mismatches.push('backgroundColor');
    }
    return mismatches;
};

/** Accent tokens (`--cp-accent-*`, `--cp-focus-ring`) whose scale is not the theme accent. */
const accentMismatches = (css: string): string[] =>
    [...mainDeclarations(css).keys()]
        .filter(name => name.startsWith('--cp-accent-') || name === '--cp-focus-ring')
        .filter(name => !ON_SOLID.test(name))
        .filter(name => tokenScales(css, name).some(scale => scale !== RADIX_THEME.accentColor));

const sourcesIn = (dir: string): string[] =>
    readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .filter(file => /\.(?:tsx?|css|astro)$/.test(file))
        .map(file => read(join(dir, file)));

const appSources = (): string[] => [...sourcesIn(APP_SRC), ...sourcesIn(SITE_SRC)];

type SourceFile = { path: string; text: string };

// Generated and installed folders, not sources (#1129).
const SKIPPED_PATH =
    /(?:^|\/)(?:node_modules|dist|dist-ssr|dev-dist|\.astro|\.vercel|test-results|playwright-report|blob-report|screen-captures|coverage)\//;
const SOURCE_FILE = /\.(?:[cm]?[jt]sx?|css|astro|html|svg|json|md)$/;

/** The source files under `dir` (repository-relative), pruning the skipped folders. */
const sourceFilesIn = (dir: string): SourceFile[] =>
    readdirSync(join(REPO_ROOT, dir), { withFileTypes: true }).flatMap(entry => {
        const path = `${dir}/${entry.name}`;
        if (entry.isDirectory()) {
            return SKIPPED_PATH.test(`${path}/`) ? [] : sourceFilesIn(path);
        }
        return entry.isFile() && SOURCE_FILE.test(entry.name)
            ? [{ path, text: read(join(REPO_ROOT, path)) }]
            : [];
    });

/**
 * Every source of every app (`apps/*`) and package (`packages/*`) except packages/tokens
 * (#1129): code, styles, Astro, HTML, SVG, JSON and Markdown, without the skipped folders.
 */
const nonTokenSources = (): SourceFile[] =>
    ['apps', 'packages']
        .flatMap(group =>
            readdirSync(join(REPO_ROOT, group), { withFileTypes: true })
                .filter(entry => entry.isDirectory())
                .map(entry => `${group}/${entry.name}`),
        )
        .filter(dir => dir !== 'packages/tokens')
        .flatMap(sourceFilesIn);

/**
 * Paths of the sources that use `--cp-debt-owed-muted` (#1129): it is only the base that
 * `--cp-debt-owed` darkens inside tokens.css, not a role for UI code.
 */
const mutedDebtUses = (sources: readonly SourceFile[]): string[] =>
    sources
        .filter(({ text }) => /(?<![\w-])--cp-debt-owed-muted(?![\w-])/.test(text))
        .map(({ path }) => path);

/** `title1` → `title-1`, `amountHero` → `amount-hero`. */
const kebab = (name: string): string =>
    name.replace(/[A-Z]/g, char => `-${char.toLowerCase()}`).replace(/(\d+)/g, '-$1');

/**
 * TYPE_ROLES entries whose `--cp-type-<role>` is not built from the same steps, CSS_TYPE_ROLES
 * entries not built from their own `--cp-font-size-<role>` (bold), or missing roles.
 */
const typeRoleMismatches = (css: string): string[] => {
    const declarations = mainDeclarations(css);
    const mismatches = [
        ...Object.entries(TYPE_ROLES)
            .filter(
                ([role, { size, weight }]) =>
                    declarations.get(`--cp-type-${kebab(role)}`) !==
                    `var(--cp-font-weight-${weight}) var(--cp-font-size-${size}) / var(--cp-line-height-${size}) var(--cp-font-sans)`,
            )
            .map(([role]) => role),
        ...CSS_TYPE_ROLES.filter(
            role =>
                declarations.get(`--cp-type-${role}`) !==
                `var(--cp-font-weight-bold) var(--cp-font-size-${role}) / var(--cp-line-height-${role}) var(--cp-font-sans)`,
        ),
    ];
    const roles = new Set<string>([...Object.keys(TYPE_ROLES).map(kebab), ...CSS_TYPE_ROLES]);
    const extra = [...declarations.keys()]
        .filter(name => name.startsWith('--cp-type-') && !name.endsWith('-tracking'))
        .filter(name => !roles.has(name.slice('--cp-type-'.length)));
    return [...mismatches, ...extra];
};

describe('1. RADIX_PALETTES', () => {
    test('equals the @imports of radix-colors.css, in order', () => {
        expect(importedScales(RADIX_COLORS_CSS)).toEqual([...RADIX_PALETTES]);
    });

    test('covers the palette literals in apps/app/src, apps/site/src and the theme constants', () => {
        expect(missingPalettes(appSources())).toEqual([]);
        expect(missingPalettes([`accentColor: '${RADIX_THEME.accentColor}'`])).toEqual([]);
        expect(missingPalettes([`grayColor: '${RADIX_THEME.grayColor}'`])).toEqual([]);
        for (const color of Object.values(PROP_COLOR)) {
            expect(missingPalettes([`color="${color}"`])).toEqual([]);
        }
    });

    test('negative: a palette that is not imported is reported', () => {
        expect(
            missingPalettes(['<Badge color="lime" />', "{ color: 'ruby' }", 'var(--sage-a3)']),
        ).toEqual(['lime', 'ruby', 'sage']);
        expect(missingPalettes(["{ color: 'transparent' }", '#add-expense'])).toEqual([]);
    });
});

describe('1b. RADIX_PALETTES composition', () => {
    test('equals the role scales, the category palette and the component-only scales', () => {
        const union = new Set<string>([...ROLE_SCALES, ...CATEGORY_PALETTE, ...COMPONENT_SCALES]);
        expect([...union].sort()).toEqual([...RADIX_PALETTES].sort());
    });

    test('ROLE_SCALES equal the scales of the roles block', () => {
        expect(referencedScales(roleDeclarations(TOKENS_CSS))).toEqual([...ROLE_SCALES].sort());
    });

    test('CATEGORY_PALETTE equals the colors of constants/category-ui.ts', () => {
        const colors = [...read(CATEGORY_UI).matchAll(/color: '([a-z]+)'/g)].map(
            match => match[1] ?? '',
        );
        expect([...new Set(colors)].sort()).toEqual([...CATEGORY_PALETTE].sort());
    });

    test('COMPONENT_SCALES are the component-block scales that are no role or category scale', () => {
        const shared = new Set<string>([...ROLE_SCALES, ...CATEGORY_PALETTE]);
        expect(
            referencedScales(componentDeclarations(TOKENS_CSS)).filter(name => !shared.has(name)),
        ).toEqual([...COMPONENT_SCALES].sort());
    });
});

describe('2. tokens.css references', () => {
    test('every color references an imported concrete scale; literals only for the D23 exceptions', () => {
        expect(roleDeclarations(TOKENS_CSS).size).toBeGreaterThan(0);
        expect(componentDeclarations(TOKENS_CSS).size).toBeGreaterThan(0);
        expect(tokenViolations(TOKENS_CSS)).toEqual([]);
    });

    test('no duplicates across the main blocks; component tokens only in their block', () => {
        expect(duplicateTokens(TOKENS_CSS)).toEqual([]);
        expect(blockViolations(TOKENS_CSS)).toEqual([]);
    });

    test('no --cp-selection-* tokens and no jade in the roles block (merged into grass)', () => {
        expect(
            [...mainDeclarations(TOKENS_CSS).keys()].filter(name =>
                name.startsWith('--cp-selection-'),
            ),
        ).toEqual([]);
        expect(referencedScales(roleDeclarations(TOKENS_CSS))).not.toContain('jade');
    });

    test('negative: duplicates, misplaced component tokens and repeated role values are reported', () => {
        const css = `:root {
            --cp-a: var(--grass-7);
            --cp-invite-glow: var(--grass-7);
        }
        .dark { --cp-a: var(--grass-8); }
:root {
            --cp-a: var(--grass-9);
            --cp-nav-highlight: var(--grass-7);
            --cp-other: var(--olive-1);
        }`;
        expect(duplicateTokens(css)).toEqual(['--cp-a']);
        expect(blockViolations(css)).toEqual([
            '--cp-invite-glow: component token in the roles block',
            '--cp-a: not a component token',
            '--cp-nav-highlight: use var(--cp-invite-glow)',
            '--cp-other: not a component token',
        ]);
    });

    test('reduced motion zeroes every duration', () => {
        const durations = [...mainDeclarations(TOKENS_CSS).keys()].filter(name =>
            name.startsWith('--cp-duration-'),
        );
        const reduced =
            /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*)\}\s*$/.exec(TOKENS_CSS)?.[1] ??
            '';
        expect(durations.length).toBeGreaterThan(0);
        for (const name of durations) {
            expect(reduced).toContain(`${name}: 0ms;`);
        }
    });

    test('negative: --accent-*, --gray-*, a missing scale or step, literals and duplicates are reported', () => {
        const css = `:root {
            --cp-a: var(--accent-9);
            --cp-b: var(--gray-11);
            --cp-c: var(--lime-9);
            --cp-d: #000;
            --cp-e: 0 1px rgba(0, 0, 0, 0.1);
            --cp-f: white;
            --cp-g: transparent;
            --cp-h: var(--olive-13);
            --cp-shadow-x: 0 1px var(--olive-a6);
            --cp-ok: var(--olive-a6);
            --cp-media-on: #ffffff;
            --cp-media-scrim: black;
            --cp-x: var(--accent-9);
            --cp-y: var(--cp-missing);
            --cp-mix: color-mix(in srgb, var(--grass-11), black 10%);
            --cp-mix-white: color-mix(in srgb, var(--grass-11), white 10%);
            --cp-elevation-2: 0 1px 2px rgba(0, 0, 0, 0.5);
            --cp-elevation-3: 0 1px 2px #000000;
            --cp-fill-scrim: rgba(0, 0, 0, 0.6);
            --cp-alpha-mix: color-mix(in srgb, var(--grass-a8), black 10%);
        }
        .dark {
            --cp-ok: var(--gray-1);
            --cp-x: var(--olive-9);
        }
        .dark, .dark-theme {
            --cp-fill-scrim: rgba(0, 0, 0, 0.6);
            --cp-elevation-1: 0 1px #000000;
        }`;
        expect(tokenViolations(css)).toEqual([
            '--cp-a: --accent-9',
            '--cp-b: --gray-11',
            '--cp-c: --lime-9',
            '--cp-d: literal #000',
            '--cp-e: literal 0 1px rgba(0, 0, 0, 0.1)',
            '--cp-f: not a scale step white',
            '--cp-g: not a scale step transparent',
            '--cp-h: --olive-13 (no such step)',
            '--cp-media-scrim: not a hex literal black',
            '--cp-x: --accent-9',
            '--cp-y: --cp-missing (not declared)',
            '--cp-mix-white: not a scale step color-mix(in srgb, var(--grass-11), white 10%)',
            '--cp-elevation-3: literal 0 1px 2px #000000',
            '--cp-fill-scrim: literal rgba(0, 0, 0, 0.6)',
            '--cp-alpha-mix: not a scale step color-mix(in srgb, var(--grass-a8), black 10%)',
            '--cp-ok: --gray-1',
            '--cp-elevation-1: not an rgba() literal 0 1px #000000',
        ]);
    });
});

describe('3. brand colors', () => {
    test('BRAND_COLORS equal the light values of --cp-brand-primary and --cp-surface-base', () => {
        expect(brandMismatches(TOKENS_CSS)).toEqual([]);
    });

    test('the --cp-accent-* and --cp-focus-ring scales are RADIX_THEME.accentColor', () => {
        expect(accentMismatches(TOKENS_CSS)).toEqual([]);
        expect(PROP_COLOR.accent).toBe(RADIX_THEME.accentColor);
    });

    test('negative: a brand step or scale that differs from BRAND_COLORS/RADIX_THEME is reported', () => {
        const root = (brand: string, surface = 'olive-1'): string =>
            `:root { --cp-brand-primary: var(--${brand}); --cp-surface-base: var(--${surface}); }`;
        expect(brandMismatches(root('grass-10'))).toEqual(['themeColor']);
        expect(brandMismatches(root('green-9'))).toEqual(['brand scale green', 'themeColor']);
        expect(brandMismatches(root('grass-9', 'olive-2'))).toEqual(['backgroundColor']);
        // Only the main block counts: a later override does not hide or replace it.
        expect(
            brandMismatches(`${root('grass-10')} .dark { --cp-brand-primary: var(--grass-9); }`),
        ).toEqual(['themeColor']);
        expect(
            accentMismatches(
                ':root { --cp-accent-solid: var(--green-9); --cp-focus-ring: var(--grass-a8); }',
            ),
        ).toEqual(['--cp-accent-solid']);
        // A dark override counts; the label on the fill does not.
        expect(
            accentMismatches(
                ':root { --cp-accent-text: var(--grass-11); --cp-accent-on-solid: var(--olive-1); } .dark, .dark-theme { --cp-accent-text: var(--green-11); }',
            ),
        ).toEqual(['--cp-accent-text']);
    });
});

describe('3a. brand mark colors (#1037)', () => {
    const hexes = (source: string): string[] =>
        [...source.matchAll(/#[0-9a-f]{6}\b/gi)].map(match => (match[0] ?? '').toUpperCase());

    test('--cp-brand-mark-* equal BRAND_MARK_COLORS; the dark gold is goldOnDark', () => {
        const main = mainDeclarations(TOKENS_CSS);
        expect(main.get('--cp-brand-mark-green')?.toUpperCase()).toBe(BRAND_MARK_COLORS.green);
        expect(main.get('--cp-brand-mark-gold')?.toUpperCase()).toBe(BRAND_MARK_COLORS.gold);
        expect(darkDeclarations(TOKENS_CSS).get('--cp-brand-mark-gold')?.toUpperCase()).toBe(
            BRAND_MARK_COLORS.goldOnDark,
        );
    });

    test('the SVG sources in assets/ use only BRAND_MARK_COLORS', () => {
        const allowed: string[] = Object.values(BRAND_MARK_COLORS);
        const files = readdirSync(ASSETS_DIR).filter(file => file.endsWith('.svg'));
        expect(files.length).toBeGreaterThan(0);
        for (const file of files) {
            const colors = hexes(read(join(ASSETS_DIR, file)));
            expect(colors.length, file).toBeGreaterThan(0);
            expect(
                colors.filter(color => !allowed.includes(color)),
                file,
            ).toEqual([]);
        }
    });

    // One source of geometry: the icon tiles redraw logo.svg, the favicon redraws logo-small.svg.
    const geometry = (file: string) => {
        const source = read(join(ASSETS_DIR, file));
        return {
            skew: [...source.matchAll(/transform="([^"]*skewX[^"]*)"/g)].map(match => match[1]),
            paths: [...source.matchAll(/<path[^>]*\sd="([^"]+)"/g)].map(match => match[1]),
        };
    };

    test.each([
        { copy: 'app-icon.svg', master: 'logo.svg' },
        { copy: 'app-icon-apple.svg', master: 'logo.svg' },
        { copy: 'favicon.svg', master: 'logo-small.svg' },
    ])('$copy draws the paths and the skew of $master', ({ copy, master }) => {
        const expected = geometry(master);
        expect(expected.paths).toHaveLength(3);
        expect(expected.skew).toHaveLength(1);
        expect(geometry(copy)).toEqual(expected);
    });

    test('the marks theme through --logo-primary-color/--logo-secondary-color', () => {
        for (const file of ['logo.svg', 'logo-small.svg']) {
            const source = read(join(ASSETS_DIR, file));
            expect(source, file).toContain(`var(--logo-primary-color, ${BRAND_MARK_COLORS.green})`);
            expect(source, file).toContain(
                `var(--logo-secondary-color, ${BRAND_MARK_COLORS.gold})`,
            );
        }
    });
});

describe('3a2. brand banners (#1043)', () => {
    const BANNERS_DIR = join(ASSETS_DIR, 'banners');
    const BANNERS = [
        { name: 'og', width: 1200, height: 630, marks: 2 },
        { name: 'x-header', width: 1500, height: 500, marks: 2 },
        { name: 'store', width: 1024, height: 500, marks: 1 },
    ].flatMap(banner =>
        (['light', 'dark'] as const).map(theme => ({
            ...banner,
            theme,
            file: `${banner.name}-${theme}`,
        })),
    );
    // The colour of each role per theme (brand-Banner.dc.html, brand-Lockup.dc.html).
    const ROLES = {
        light: {
            ground: BRAND_BANNER_COLORS.groundLight,
            chip: BRAND_MARK_COLORS.ink,
            tagline: BRAND_BANNER_COLORS.tagline,
            gold: BRAND_MARK_COLORS.gold,
        },
        dark: {
            ground: BRAND_BANNER_COLORS.groundDark,
            chip: BRAND_BANNER_COLORS.chipOnDark,
            tagline: BRAND_BANNER_COLORS.taglineOnDark,
            gold: BRAND_MARK_COLORS.goldOnDark,
        },
    };
    const fillOf = (source: string, id: string): string | undefined =>
        new RegExp(`<path id="${id}" fill="(#[0-9A-F]{6})"`).exec(source)?.[1];
    const pathData = (source: string, id: string): string =>
        new RegExp(`<path id="${id}" [^>]*\\sd="([^"]+)"`).exec(source)?.[1] ?? '';
    // The rightmost x of an outlined path: absolute M/L/Q commands, so x and y alternate.
    const inkRight = (d: string): number =>
        Math.max(
            ...d
                .split(/[MLQZ]/)
                .flatMap(segment => segment.trim().split(/\s+/).filter(Boolean).map(Number))
                .filter((_, index) => index % 2 === 0),
        );
    const inkLeft = (d: string): number =>
        Math.min(
            ...d
                .split(/[MLQZ]/)
                .flatMap(segment => segment.trim().split(/\s+/).filter(Boolean).map(Number))
                .filter((_, index) => index % 2 === 0),
        );
    const inkYs = (d: string): number[] =>
        d
            .split(/[MLQZ]/)
            .flatMap(segment => segment.trim().split(/\s+/).filter(Boolean).map(Number))
            .filter((_, index) => index % 2 === 1);
    const inkTop = (d: string): number => Math.min(...inkYs(d));
    const inkBottom = (d: string): number => Math.max(...inkYs(d));
    const hexes = (source: string): string[] =>
        [...source.matchAll(/#[0-9a-f]{6}\b/gi)].map(match => (match[0] ?? '').toUpperCase());
    // Each mark is a skewed group of the three pill paths; the outlined text paths are outside it.
    const marks = (source: string) =>
        [...source.matchAll(/<g transform="([^"]*skewX[^"]*)"[^>]*>([\s\S]*?)<\/g>/g)].map(
            match => ({
                skew: [match[1]],
                paths: [...(match[2] ?? '').matchAll(/<path[^>]*\sd="([^"]+)"/g)].map(
                    path => path[1],
                ),
            }),
        );
    const LOGO = read(join(ASSETS_DIR, 'logo.svg'));
    const logoMark = {
        skew: [...LOGO.matchAll(/transform="([^"]*skewX[^"]*)"/g)].map(match => match[1]),
        paths: [...LOGO.matchAll(/<path[^>]*\sd="([^"]+)"/g)].map(match => match[1]),
    };

    test('the folder holds exactly the six banners, each an SVG and a PNG', () => {
        expect(readdirSync(BANNERS_DIR).sort()).toEqual(
            BANNERS.flatMap(({ file }) => [`${file}.png`, `${file}.svg`]).sort(),
        );
    });

    test.each(BANNERS)(
        '$file: colours only from BRAND_MARK_COLORS and BRAND_BANNER_COLORS',
        ({ file }) => {
            const allowed: string[] = [
                ...Object.values(BRAND_MARK_COLORS),
                ...Object.values(BRAND_BANNER_COLORS),
            ];
            const colors = hexes(read(join(BANNERS_DIR, `${file}.svg`)));
            expect(colors.length).toBeGreaterThan(0);
            expect(colors.filter(color => !allowed.includes(color))).toEqual([]);
        },
    );

    test.each(BANNERS)(
        '$file: the marks redraw the paths and the skew of logo.svg',
        ({ file, marks: count }) => {
            expect(logoMark.paths).toHaveLength(3);
            expect(marks(read(join(BANNERS_DIR, `${file}.svg`)))).toEqual(
                Array.from({ length: count }, () => logoMark),
            );
        },
    );

    test.each(BANNERS)('$file: outlined text only, lockup B without "Chip in"', ({ file }) => {
        const source = read(join(BANNERS_DIR, `${file}.svg`));
        expect(source).not.toMatch(/<text|<tspan|font-family/);
        expect(source).not.toMatch(/chip in/i);
        for (const id of ['chip', 'in', 'tagline']) {
            expect(source).toMatch(new RegExp(`<path id="${id}" fill="#[0-9A-F]{6}" d="M`));
        }
    });

    test.each(BANNERS)('$file: each colour role has its $theme colour', ({ file, theme }) => {
        const source = read(join(BANNERS_DIR, `${file}.svg`));
        const role = ROLES[theme];
        expect(/<rect width="\d+" height="\d+" fill="(#[0-9A-F]{6})"\/>/.exec(source)?.[1]).toBe(
            role.ground,
        );
        expect(fillOf(source, 'chip')).toBe(role.chip);
        expect(fillOf(source, 'in')).toBe(BRAND_MARK_COLORS.green);
        expect(fillOf(source, 'tagline')).toBe(role.tagline);
        // The lockup mark fills each pill; the watermark fills its group, all green.
        const lockupPills = [
            ...(/<g transform="[^"]*skewX[^"]*">([\s\S]*?)<\/g>/.exec(source)?.[1] ?? '').matchAll(
                /fill="(#[0-9A-F]{6})"/g,
            ),
        ].map(match => match[1]);
        expect(lockupPills).toEqual([BRAND_MARK_COLORS.green, role.gold, BRAND_MARK_COLORS.green]);
        const watermarks = [
            ...source.matchAll(/<g transform="[^"]*skewX[^"]*" fill="(#[0-9A-F]{6})">/g),
        ].map(match => match[1]);
        expect(watermarks).toEqual(file.startsWith('store') ? [] : [BRAND_MARK_COLORS.green]);
    });

    // #1085 (brand-Lockup, align B): "win-win" starts under the middle of the "p", is tucked up
    // beside its descender, and is not counted in the lockup width, so the lockup centres on the
    // mark and the wordmark.
    test.each(BANNERS)('$file: "win-win" starts under the "p", tucked up', ({ file }) => {
        const source = read(join(BANNERS_DIR, `${file}.svg`));
        const chip = pathData(source, 'chip');
        const inn = pathData(source, 'in');
        const tagline = pathData(source, 'tagline');
        const wordmark = inkLeft(inn) - inkLeft(chip);
        expect(inkLeft(tagline)).toBeGreaterThan(inkRight(chip) - wordmark / 4);
        expect(inkLeft(tagline)).toBeLessThan(inkRight(chip));
        // Above the bottom of the "p" descender, below the baseline of "In".
        expect(inkTop(tagline)).toBeLessThan(inkBottom(chip));
        expect(inkTop(tagline)).toBeGreaterThan(inkBottom(inn));
    });

    // #1085: the tagline is "win-win" without a dot. Inter draws it in 9 contours (w, i + dot,
    // n, -, w, i + dot, n); a trailing dot would make 10.
    test.each(BANNERS)('$file: the tagline is "win-win" (9 contours, no dot)', ({ file }) => {
        const tagline = pathData(read(join(BANNERS_DIR, `${file}.svg`)), 'tagline');
        expect(tagline.match(/[Mm]/g)).toHaveLength(9);
    });

    test.each(BANNERS)(
        '$file: the mark and the wordmark centre horizontally',
        ({ file, width }) => {
            const source = read(join(BANNERS_DIR, `${file}.svg`));
            const markLeft = Number(
                /<svg x="(-?[\d.]+)"[^>]*>\s*<g transform="[^"]*skewX[^"]*">\s*<path/.exec(
                    source,
                )?.[1],
            );
            expect(
                Math.abs((markLeft + inkRight(pathData(source, 'in'))) / 2 - width / 2),
            ).toBeLessThan(3);
        },
    );

    // Google Play takes a feature graphic only as JPEG or 24-bit PNG without alpha.
    test.each(BANNERS.filter(({ name }) => name === 'store'))(
        '$file.png is a truecolour PNG without alpha, 8 bits per channel',
        ({ file }) => {
            const png = readFileSync(join(BANNERS_DIR, `${file}.png`));
            // IHDR data: width (4), height (4), bit depth (byte 24), colour type (byte 25; 2 = RGB).
            expect([png[24], png[25]]).toEqual([8, 2]);
        },
    );

    test.each(BANNERS)('$file.png is $width x $height, as its SVG', ({ file, width, height }) => {
        const source = read(join(BANNERS_DIR, `${file}.svg`));
        expect(source).toContain(
            `width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"`,
        );
        const png = readFileSync(join(BANNERS_DIR, `${file}.png`));
        // PNG signature (8), IHDR length (4) and type (4), then width and height, big-endian.
        expect(png.subarray(12, 16).toString('ascii')).toBe('IHDR');
        expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([width, height]);
    });
});

describe('3b. theme.ts constants', () => {
    test('each PROP_COLOR role is the scale of its --cp-* tokens', () => {
        const ROLE_TOKENS: Partial<Record<keyof typeof PROP_COLOR, string>> = {
            accent: '--cp-accent-',
            success: '--cp-status-success-',
            danger: '--cp-status-danger-',
            warning: '--cp-status-warning-',
            info: '--cp-status-info-',
            solo: '--cp-mode-solo-',
            debtOwed: '--cp-debt-owed',
            debtOwing: '--cp-debt-owing',
            debtSettled: '--cp-debt-settled',
        };
        // Inside `<Theme>` the prop color `gray` is the olive gray of RADIX_THEME.grayColor.
        const scaleOf = (color: string): string =>
            color === 'gray' ? RADIX_THEME.grayColor : color;
        const names = [...mainDeclarations(TOKENS_CSS).keys()].filter(name => !ON_SOLID.test(name));
        for (const [role, prefix] of Object.entries(ROLE_TOKENS)) {
            const tokens = names.filter(name => name.startsWith(prefix));
            expect(tokens.length, role).toBeGreaterThan(0);
            for (const name of tokens) {
                expect(tokenScales(TOKENS_CSS, name), name).toEqual([
                    scaleOf(PROP_COLOR[role as keyof typeof PROP_COLOR]),
                ]);
            }
        }
    });

    test('TYPE_ROLES match the --cp-type-* roles; every font size has a line height', () => {
        expect(typeRoleMismatches(TOKENS_CSS)).toEqual([]);
        const declarations = mainDeclarations(TOKENS_CSS);
        for (const step of [1, 2, 3, 4, 5, 6, 7, 8, 9, ...CSS_TYPE_ROLES]) {
            expect(declarations.has(`--cp-font-size-${step}`), `size ${step}`).toBe(true);
            expect(declarations.has(`--cp-line-height-${step}`), `line ${step}`).toBe(true);
        }
    });

    test('negative: a type role built from other steps, or one TYPE_ROLES lacks, is reported', () => {
        const css = `:root {
            --cp-type-display: var(--cp-font-weight-bold) var(--cp-font-size-8) / var(--cp-line-height-7) var(--cp-font-sans);
            --cp-type-display-tracking: -0.02em;
            --cp-type-extra: none;
        }`;
        const roles = Object.keys(TYPE_ROLES);
        expect(typeRoleMismatches(css)).toEqual([...roles, ...CSS_TYPE_ROLES, '--cp-type-extra']);
    });

    test('ICON_SIZE equals the --cp-icon-* tokens', () => {
        const icons = [...mainDeclarations(TOKENS_CSS)]
            .filter(([name]) => name.startsWith('--cp-icon-'))
            .map(([name, value]) => [name.slice('--cp-icon-'.length), value]);
        expect(Object.fromEntries(icons)).toEqual(
            Object.fromEntries(Object.entries(ICON_SIZE).map(([key, px]) => [key, `${px}px`])),
        );
    });

    test('--cp-gutter grows at BREAKPOINTS.sm', () => {
        const fromSm =
            new RegExp(`@media \\(min-width: ${BREAKPOINTS.sm}px\\) \\{([^}]*)\\}`).exec(
                stripComments(TOKENS_CSS),
            )?.[1] ?? '';
        expect(mainDeclarations(TOKENS_CSS).get('--cp-gutter')).toBe('16px');
        expect(new Map(cpEntries(fromSm)).get('--cp-gutter')).toBe('24px');
    });
});

describe('3c. layout and blocks', () => {
    test('--cp-width-shell equals DESKTOP_SHELL_MAX_WIDTH of the nav-bars constants', () => {
        const source = read(SHELL_CONSTANTS);
        const sidebar = /DESKTOP_SIDEBAR_WIDTH = '([^']+)'/.exec(source)?.[1];
        const shell = /DESKTOP_SHELL_MAX_WIDTH = `([^`]+)`/.exec(source)?.[1];
        expect(sidebar).toBeDefined();
        expect(shell).toBeDefined();
        expect(mainDeclarations(TOKENS_CSS).get('--cp-width-shell')).toBe(
            (shell ?? '').replace('${DESKTOP_SIDEBAR_WIDTH}', sidebar ?? ''),
        );
    });

    test('every top-level block but the dark overrides has the selector list of the first; the dark, gutter (sm) and display (md) blocks follow the main blocks', () => {
        const selectors = topLevelSelectors(TOKENS_CSS);
        expect(selectors.length).toBe(6);
        expect(selectors.filter(selector => selector === DARK_SELECTORS)).toHaveLength(1);
        expect(new Set(selectors.filter(selector => selector !== DARK_SELECTORS)).size).toBe(1);
        const heads = topLevelHeads(TOKENS_CSS);
        const gutter = heads.findIndex(head => head.startsWith('@media (min-width:'));
        const dark = heads.findIndex(head => head.replace(/\s+/g, ' ') === DARK_SELECTORS);
        const lastMain = heads.map(head => head.startsWith(':root')).lastIndexOf(true);
        expect(lastMain).toBe(1);
        expect(dark).toBe(lastMain + 1);
        expect(gutter).toBeGreaterThan(dark);
        const display = heads.indexOf(`@media (min-width: ${BREAKPOINTS.md}px)`);
        expect(heads[gutter]).toBe(`@media (min-width: ${BREAKPOINTS.sm}px)`);
        expect(display).toBe(gutter + 1);
    });

    test('the dark block overrides only DARK_OVERRIDES, each declared in a main block', () => {
        const dark = darkDeclarations(TOKENS_CSS);
        expect([...dark.keys()]).toEqual(DARK_OVERRIDES);
        for (const name of DARK_OVERRIDES) {
            expect(mainDeclarations(TOKENS_CSS).has(name), name).toBe(true);
        }
    });

    test('negative: a block with another selector list is reported', () => {
        const css = `:root,
.dark {
    --cp-a: 1px;
}
:root {
    --cp-b: 1px;
}
@media (min-width: 768px) {
    :root,
    .dark {
        --cp-a: 2px;
    }
}`;
        expect(new Set(topLevelSelectors(css)).size).toBe(2);
    });
});

describe('4. z-index scale', () => {
    // #714: the top layer (offline status, toasts, the update-required screen) sits above Radix
    // dialog content (1) on small steps of this scale, so the order must hold.
    test('content < raised < floating < toast < blocking, all small integers', () => {
        const steps = ['content', 'raised', 'floating', 'toast', 'blocking'].map(name => {
            const match = new RegExp(`--cp-z-${name}:\\s*(\\d+);`).exec(TOKENS_CSS);

            expect(match, `--cp-z-${name}`).not.toBeNull();
            return Number(match?.[1]);
        });

        expect(steps).toEqual([...steps].sort((a, b) => a - b));
        expect(new Set(steps).size).toBe(steps.length);
        expect(steps[1]).toBe(1);
        expect(Math.max(...steps)).toBeLessThan(10);
    });

    // #1072: a picker opened from an overlay portals after it; on the same layer DOM order puts it
    // on top. Radix copies the content's z-index into its wrapper on mount, so the content carries
    // it. jsdom does not paint, so the contract is guarded as text.
    test('Radix Themes popper content sits on raised, and the overlay scrim and panel no higher', () => {
        const zIndexOf = (css: string, selector: string): string | undefined => {
            const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const rule = new RegExp(`(?:^|\\n)${escaped}\\s*\\{[^}]*?z-index:\\s*([^;]+);`);
            return rule.exec(css)?.[1]?.trim();
        };
        const overrides = read(join(APP_SRC, 'styles/radixStylesOverwrite.css'));
        const overlay = read(join(APP_SRC, 'basics/overlays/Overlay.module.css'));

        expect(
            zIndexOf(overrides, '.rt-PopperContent,\n.rt-SelectContent,\n.rt-TooltipContent'),
        ).toBe('var(--cp-z-raised)');
        expect(zIndexOf(overlay, '.scrim')).toBe('var(--cp-z-raised)');
        expect(zIndexOf(overlay, '.panel')).toBe('var(--cp-z-raised)');
        expect(overlay).not.toMatch(/z-index:\s*var\(--cp-z-(?:floating|toast|blocking)\)/);
    });
});

describe('4b. Field focus ring (#1072)', () => {
    // Owner option A: a focused field shows one indicator, the 2 px T9 ring over the border
    // (offset -1 px). No accent border, no inset shadow, no 2 px gap (a second ring). Invalid and
    // read-only boxes keep their border visible: there the ring sits just outside it (offset 0).
    // Read from disk here: the app's vitest turns any `.module.css` import into a class proxy.
    const FIELD_CSS = read(join(APP_SRC, 'basics/field/Field.module.css'));

    /** Every innermost `selector { body }` rule of the stylesheet, comments removed. */
    const rules = (css: string): { selector: string; body: string }[] =>
        [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(
            ([, selector = '', body = '']) => ({ selector: selector.trim(), body }),
        );

    const focusRules = rules(FIELD_CSS).filter(({ selector }) => selector.includes(':focus'));

    const selectorsOf = (selector: string) => selector.split(',').map(part => part.trim());

    test('the stylesheet has no nested rules the flat parser would miss', () => {
        // A nested block leaves `&` or the parent's declarations (`;`) in the parsed selector.
        for (const { selector } of rules(FIELD_CSS)) {
            expect(selector, selector).not.toMatch(/[;&]/);
        }
    });

    test('the .box focus rule draws one 2 px ring over the border', () => {
        const base = focusRules.filter(({ selector }) =>
            selectorsOf(selector).every(part => part.startsWith('.box:has(')),
        );

        expect(base.map(({ selector }) => selectorsOf(selector))).toEqual([
            ['.box:has(.input:focus)', '.box:has(.input:focus-visible)'],
        ]);
        const body = base[0]?.body ?? '';

        expect(body).toMatch(
            /outline:\s*var\(--cp-focus-ring-width\)\s+solid\s+var\(--cp-focus-ring\);/,
        );
        expect(body).toMatch(/outline-offset:\s*-1px;/);
    });

    test('invalid and read-only focus move the ring just outside the border', () => {
        const states = focusRules.filter(({ selector }) =>
            selectorsOf(selector).some(part => /^\.box\[data-(invalid|readonly)\]/.test(part)),
        );

        expect(states.map(({ selector }) => selectorsOf(selector))).toEqual([
            [
                '.box[data-invalid]:has(.input:focus)',
                '.box[data-invalid]:has(.input:focus-visible)',
                '.box[data-readonly]:has(.input:focus)',
                '.box[data-readonly]:has(.input:focus-visible)',
            ],
        ]);
        expect(states[0]?.body.trim()).toBe('outline-offset: 0;');
    });

    test('no focus rule changes the border, adds a shadow or uses the 2 px outside offset', () => {
        expect(focusRules.length).toBeGreaterThan(0);
        for (const { selector, body } of focusRules) {
            expect(body, selector).not.toMatch(/\bborder[\w-]*\s*:/);
            expect(body, selector).not.toMatch(/box-shadow\s*:/);
            expect(body, selector).not.toMatch(/--_state-color\s*:/);
            expect(body, selector).not.toContain('--cp-focus-ring-offset');
        }
    });
});

// #1034 (D37): the measured pairs. Colours come from the scale files that radix-colors.css
// imports (their sRGB blocks); an alpha step is composited over what lies under it.
type Theme = 'light' | 'dark';
type Rgba = [number, number, number, number];

/** The sRGB hex of every step of the imported scales, per theme. */
const radixHex = (theme: Theme): Map<string, string> => {
    const block =
        theme === 'light'
            ? /^:root, \.light, \.light-theme \{([^}]*)\}/m
            : /^\.dark, \.dark-theme \{([^}]*)\}/m;
    return new Map(
        importedScales(RADIX_COLORS_CSS).flatMap(scale =>
            [
                ...(block.exec(scaleCss(scale))?.[1] ?? '').matchAll(
                    /(--[a-z]+-a?\d+):\s*(#[0-9a-f]{6,8});/g,
                ),
            ].map(match => [match[1] ?? '', match[2] ?? ''] as const),
        ),
    );
};
const RADIX_HEX = { light: radixHex('light'), dark: radixHex('dark') };

/** The declarations in effect per theme: the main blocks, plus the dark block in dark. */
const themeDeclarations = (css: string, theme: Theme): Map<string, string> =>
    theme === 'light'
        ? mainDeclarations(css)
        : new Map([...mainDeclarations(css), ...darkDeclarations(css)]);

const parseHex = (hex: string): Rgba => {
    const digits = hex.slice(1);
    const channel = (index: number): number => parseInt(digits.slice(index, index + 2), 16);
    return [channel(0), channel(2), channel(4), digits.length === 8 ? channel(6) / 255 : 1];
};

/** A colour token's value in a theme: a step, a darkened step (color-mix) or another token. */
const resolveColor = (css: string, theme: Theme, value: string): Rgba => {
    const declarations = themeDeclarations(css, theme);
    // A literal exception, e.g. the media white that labels the dark primary (#1151).
    if (HEX_LITERAL.test(value)) {
        return parseHex(value);
    }
    const mutedDark = MIX_MUTED_STEP.exec(value);
    if (mutedDark !== null) {
        const [red, green, blue, alpha] = resolveColor(css, theme, mutedDark[1] ?? '');
        const keep = 1 - Number(mutedDark[2]) / 100;
        return [red * keep, green * keep, blue * keep, alpha];
    }
    const mix = MIX_STEP.exec(value);
    if (mix !== null) {
        const [red, green, blue, alpha] = resolveColor(css, theme, `var(${mix[1] ?? ''})`);
        if (alpha !== 1) {
            throw new Error(`a darkened alpha colour: ${value}`);
        }
        const keep = 1 - Number(mix[3]) / 100;
        return [red * keep, green * keep, blue * keep, alpha];
    }
    // `color-mix(in srgb, A P%, B)`: per channel P% of A and the rest of B, in gamma-encoded sRGB.
    const two = MIX_TWO.exec(value);
    if (two !== null) {
        const first = resolveColor(css, theme, `var(${two[1] ?? ''})`);
        const second = resolveColor(css, theme, 'var(--olive-11)');
        const share = Number(two[3]) / 100;
        const blend = (index: 0 | 1 | 2 | 3): number =>
            first[index] * share + second[index] * (1 - share);
        return [blend(0), blend(1), blend(2), blend(3)];
    }
    const ref = /^var\((--[a-z0-9-]+)\)$/.exec(value)?.[1] ?? '';
    if (ref.startsWith('--cp-')) {
        return resolveColor(css, theme, declarations.get(ref) ?? '');
    }
    const hex = RADIX_HEX[theme].get(ref);
    if (hex === undefined) {
        throw new Error(`not a colour: ${value}`);
    }
    return parseHex(hex);
};

const over = ([red, green, blue, alpha]: Rgba, under: Rgba): Rgba => [
    red * alpha + under[0] * (1 - alpha),
    green * alpha + under[1] * (1 - alpha),
    blue * alpha + under[2] * (1 - alpha),
    1,
];

const luminance = (color: Rgba): number => {
    const [red = 0, green = 0, blue = 0] = color
        .slice(0, 3)
        .map(channel => channel / 255)
        .map(channel =>
            channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
        );
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

/**
 * The WCAG contrast of `fg` over the stack `layers` (bottom first; tokens), each composited over
 * the one below, the bottom over black.
 */
const contrast = (css: string, theme: Theme, fg: string, layers: string[]): number => {
    const color = (token: string): Rgba => resolveColor(css, theme, `var(${token})`);
    const ground = layers.reduce<Rgba>((under, token) => over(color(token), under), [0, 0, 0, 1]);
    const [a, b] = [luminance(over(color(fg), ground)), luminance(ground)];
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};

const THEMES: Theme[] = ['light', 'dark'];
const SURFACES = ['--cp-surface-page', '--cp-surface-card'];
const TEXT = 4.5;
const BOUNDARY = 3;

/** Every pair below its minimum, as `theme surface: fg on layers = ratio`. */
const failures = (css: string, pairs: { fg: string; on?: string[]; min: number }[]): string[] =>
    THEMES.flatMap(theme =>
        SURFACES.flatMap(surface =>
            pairs
                .map(({ fg, on = [], min }) => ({
                    label: `${theme} ${surface}: ${fg} on ${on.join(' + ') || 'surface'}`,
                    ratio: contrast(css, theme, fg, [surface, ...on]),
                    min,
                }))
                .filter(({ ratio, min }) => ratio < min)
                .map(({ label, ratio }) => `${label} = ${ratio.toFixed(2)}`),
        ),
    );

const colorString = (css: string, theme: Theme, token: string): string =>
    resolveColor(css, theme, `var(${token})`)
        .map(channel => channel.toFixed(3))
        .join(',');

describe('5. contrast of the #1034 roles (light and dark, on page and card)', () => {
    test('T1 primary: the label passes on the fill, hover and pressed', () => {
        const pairs = ['', '-hover', '-pressed'].map(state => ({
            fg: '--cp-accent-on-solid',
            on: [`--cp-accent-solid${state}`],
            min: TEXT,
        }));
        expect(failures(TOKENS_CSS, pairs)).toEqual([]);
    });

    test('#1151 primary fill: 3:1 on page and card in every state; dark label white, light label text-inverse', () => {
        const pairs = ['', '-hover', '-pressed'].map(state => ({
            fg: `--cp-accent-solid${state}`,
            min: BOUNDARY,
        }));
        expect(failures(TOKENS_CSS, pairs)).toEqual([]);
        expect(darkDeclarations(TOKENS_CSS).get('--cp-accent-on-solid')).toBe('var(--cp-media-on)');
        expect(mainDeclarations(TOKENS_CSS).get('--cp-accent-on-solid')).toBe(
            'var(--cp-text-inverse)',
        );
    });

    test('negative #1151: the old dark label on the new dark fill fails 4.5:1', () => {
        const css = TOKENS_CSS.replace(
            '--cp-accent-on-solid: var(--cp-media-on);',
            '--cp-accent-on-solid: var(--cp-text-inverse);',
        );
        expect(css).not.toBe(TOKENS_CSS);
        const pairs = [{ fg: '--cp-accent-on-solid', on: ['--cp-accent-solid'], min: TEXT }];
        expect(failures(css, pairs).filter(failure => failure.startsWith('dark'))).toHaveLength(2);
    });

    test('#1156 destructive fill: 3:1 on page and card in every state; dark label white, light label text-inverse', () => {
        const pairs = ['', '-hover', '-pressed'].map(state => ({
            fg: `--cp-status-danger-solid${state}`,
            min: BOUNDARY,
        }));
        expect(failures(TOKENS_CSS, pairs)).toEqual([]);
        expect(darkDeclarations(TOKENS_CSS).get('--cp-status-danger-on-solid')).toBe(
            'var(--cp-media-on)',
        );
        expect(mainDeclarations(TOKENS_CSS).get('--cp-status-danger-on-solid')).toBe(
            'var(--cp-text-inverse)',
        );
    });

    test('#1156 dark destructive fill resolves to option A: red-9 + 9 / 15 / 21 % black', () => {
        const EXPECTED: Record<string, string> = {
            '--cp-status-danger-solid': '#d04246',
            '--cp-status-danger-solid-hover': '#c33d41',
            '--cp-status-danger-solid-pressed': '#b5393d',
            '--cp-status-danger-on-solid': '#ffffff',
        };
        for (const [token, hex] of Object.entries(EXPECTED)) {
            const actual = resolveColor(TOKENS_CSS, 'dark', `var(${token})`).slice(0, 3);
            const channels = parseHex(hex).slice(0, 3);
            const distance = Math.max(
                ...actual.map((channel, index) => Math.abs(channel - (channels[index] ?? 0))),
            );
            expect(distance, token).toBeLessThanOrEqual(1);
        }
    });

    test('negative #1156: the old dark label on the new dark destructive fill fails 4.5:1', () => {
        const css = TOKENS_CSS.replace(
            '--cp-status-danger-on-solid: var(--cp-media-on);',
            '--cp-status-danger-on-solid: var(--cp-text-inverse);',
        );
        expect(css).not.toBe(TOKENS_CSS);
        const pairs = [
            { fg: '--cp-status-danger-on-solid', on: ['--cp-status-danger-solid'], min: TEXT },
        ];
        expect(failures(css, pairs).filter(failure => failure.startsWith('dark'))).toHaveLength(2);
    });

    test('T2 destructive: the label passes on the fill, hover and pressed', () => {
        const pairs = ['', '-hover', '-pressed'].map(state => ({
            fg: '--cp-status-danger-on-solid',
            on: [`--cp-status-danger-solid${state}`],
            min: TEXT,
        }));
        expect(failures(TOKENS_CSS, pairs)).toEqual([]);
    });

    test('R3: rest, hover and pressed are visibly different for the primary, destructive and tertiary buttons', () => {
        // Adjacent states (rest-hover, hover-pressed, rest-pressed) differ by at least `min`:1.
        // Solid fills 1.1; the tertiary states are the surface, +olive-a2, +olive-a3 (measured
        // minimum 1.05, asserted at 1.045; tokens.md).
        const groups = [
            {
                states: [
                    '--cp-accent-solid',
                    '--cp-accent-solid-hover',
                    '--cp-accent-solid-pressed',
                ],
                min: 1.1,
            },
            {
                states: [
                    '--cp-status-danger-solid',
                    '--cp-status-danger-solid-hover',
                    '--cp-status-danger-solid-pressed',
                ],
                min: 1.1,
            },
        ];
        const ratio = (theme: Theme, a: string[], b: string[]): number => {
            const stack = (layers: string[]): Rgba =>
                layers.reduce<Rgba>(
                    (under, token) => over(resolveColor(TOKENS_CSS, theme, `var(${token})`), under),
                    [0, 0, 0, 1],
                );
            const [x, y] = [luminance(stack(a)), luminance(stack(b))];
            return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
        };
        const pairsOf = (states: string[][]): [string[], string[]][] => [
            [states[0] ?? [], states[1] ?? []],
            [states[1] ?? [], states[2] ?? []],
            [states[0] ?? [], states[2] ?? []],
        ];
        const weak: string[] = [];
        for (const theme of THEMES) {
            for (const { states, min } of groups) {
                for (const [a, b] of pairsOf(states.map(token => [token]))) {
                    if (ratio(theme, a, b) < min) {
                        weak.push(`${theme} ${a.join('+')} vs ${b.join('+')}`);
                    }
                }
            }
            for (const surface of SURFACES) {
                const tertiary = [
                    [surface],
                    [surface, '--cp-fill-hover'],
                    [surface, '--cp-fill-pressed'],
                ];
                for (const [a, b] of pairsOf(tertiary)) {
                    if (ratio(theme, a, b) < 1.045) {
                        weak.push(`${theme} ${a.join('+')} vs ${b.join('+')}`);
                    }
                }
            }
        }
        expect(weak).toEqual([]);
    });

    test('T3: the card differs from the page; T5b and Q-segmented: primary text on the secondary fill', () => {
        for (const theme of THEMES) {
            expect(colorString(TOKENS_CSS, theme, '--cp-surface-card')).not.toBe(
                colorString(TOKENS_CSS, theme, '--cp-surface-page'),
            );
        }
        const fills = [
            '--cp-fill-secondary',
            '--cp-fill-secondary-hover',
            '--cp-fill-secondary-pressed',
        ];
        // Rest, hover and pressed of the secondary button are three different fills (#1035).
        for (const theme of THEMES) {
            const colors = fills.map(fill => colorString(TOKENS_CSS, theme, fill));
            expect(new Set(colors).size, theme).toBe(fills.length);
        }
        const pairs = fills.map(fill => ({
            fg: '--cp-text-primary',
            on: [fill],
            min: TEXT,
        }));
        expect(failures(TOKENS_CSS, pairs)).toEqual([]);
    });

    test('T9 focus ring and T10 control and field borders: 3:1 on page and card', () => {
        const pairs = ['--cp-focus-ring', '--cp-border-control', '--cp-border-field'].map(fg => ({
            fg,
            min: BOUNDARY,
        }));
        expect(failures(TOKENS_CSS, pairs)).toEqual([]);
    });

    test('Q-text (F12) and Q-transient (F20): text roles, placeholder and the tertiary hover/pressed pass', () => {
        const text = [
            '--cp-text-primary',
            '--cp-text-secondary',
            '--cp-text-muted',
            '--cp-text-placeholder',
            '--cp-accent-text',
            '--cp-status-success-text',
            '--cp-status-danger-text',
            '--cp-status-warning-text',
            '--cp-status-info-text',
            '--cp-debt-owed',
            '--cp-debt-owing',
            '--cp-debt-settled',
            '--cp-mode-solo-text',
        ];
        const pairs = text.flatMap(fg =>
            [[], ['--cp-fill-hover'], ['--cp-fill-pressed']].map(on => ({ fg, on, min: TEXT })),
        );
        expect(failures(TOKENS_CSS, pairs)).toEqual([]);
    });

    test('Q-badge (F13, T11): badge text passes on its status surface', () => {
        const pairs = ['success', 'danger', 'warning', 'info'].map(status => ({
            fg: `--cp-status-${status}-badge-text`,
            on: [`--cp-status-${status}-surface`],
            min: TEXT,
        }));
        expect(failures(TOKENS_CSS, pairs)).toEqual([]);
    });

    test('Q-avatar: the initials pass on their surface; toast text passes on the inverse surface', () => {
        const pairs = [
            ...AVATAR_COLORS.map(color => ({
                fg: `--cp-avatar-${color}-text`,
                on: [`--cp-avatar-${color}-surface`],
                min: TEXT,
            })),
            { fg: '--cp-text-inverse', on: ['--cp-surface-inverse'], min: TEXT },
        ];
        expect(failures(TOKENS_CSS, pairs)).toEqual([]);
    });

    test('T8: dark elevation and scrim are black, with no Radix step (the alphas are light in dark)', () => {
        const dark = darkDeclarations(TOKENS_CSS);
        for (const name of [
            '--cp-elevation-1',
            '--cp-elevation-2',
            '--cp-elevation-3',
            '--cp-fill-scrim',
        ]) {
            const value = dark.get(name) ?? '';
            const colors = [...value.matchAll(RGBA)];
            expect(colors.length, name).toBeGreaterThan(0);
            expect(value, name).not.toMatch(/var\(/);
            expect(
                colors.filter(([, red, green, blue]) =>
                    [red, green, blue].some(c => Number(c) !== 0),
                ),
                name,
            ).toEqual([]);
        }
        expect(dark.get('--cp-fill-scrim')).toBe('rgba(0, 0, 0, 0.6)');
    });

    test('negative: the old white-on-grass-9 primary and grass-a8 light focus ring are reported', () => {
        const css = `:root {
            --cp-surface-page: var(--olive-3);
            --cp-surface-card: var(--olive-1);
            --cp-on: var(--olive-1);
            --cp-fill: var(--grass-9);
            --cp-ring: var(--grass-a8);
            --cp-text: color-mix(in srgb, var(--grass-11), black 15%);
        }`;
        const light = failures(css, [
            { fg: '--cp-on', on: ['--cp-fill'], min: TEXT },
            { fg: '--cp-ring', min: BOUNDARY },
            { fg: '--cp-text', min: TEXT },
        ]).filter(failure => failure.startsWith('light'));
        expect(light).toEqual([
            'light --cp-surface-page: --cp-on on --cp-fill = 2.97',
            'light --cp-surface-page: --cp-ring on surface = 2.23',
            'light --cp-surface-card: --cp-on on --cp-fill = 2.97',
            'light --cp-surface-card: --cp-ring on surface = 2.35',
        ]);
        expect(contrast(css, 'light', '--cp-text', ['--cp-surface-page'])).toBeCloseTo(5.73, 2);
    });
});

describe('5b. #1092 muted palette', () => {
    const hexOf = (theme: Theme, token: string): string =>
        `#${resolveColor(TOKENS_CSS, theme, `var(${token})`)
            .slice(0, 3)
            .map(channel => Math.round(channel).toString(16).padStart(2, '0'))
            .join('')}`;
    /** The largest channel difference between two `#rrggbb` colours. */
    const distance = (a: string, b: string): number =>
        Math.max(
            ...([0, 1, 2] as const).map(index => Math.abs(parseHex(a)[index] - parseHex(b)[index])),
        );

    test('debt and accent roles resolve to the approved sRGB values (within 1 per channel)', () => {
        const EXPECTED: Record<Theme, Record<string, string>> = {
            light: {
                '--cp-debt-owed-muted': '#37785a',
                '--cp-debt-owed': '#336f53',
                '--cp-debt-owing': '#a84041',
                '--cp-accent-solid': '#357942',
                '--cp-accent-solid-hover': '#306d3b',
                '--cp-accent-solid-pressed': '#2a6135',
                '--cp-accent-text': '#2d6738',
                '--cp-accent-on-solid': '#fcfdfc',
            },
            dark: {
                '--cp-debt-owed': '#6bc999',
                '--cp-debt-owing': '#dfa29d',
                // #1151: option A at 24/29/34% black (26/30/34% fails R3)
                '--cp-accent-solid': '#458150',
                '--cp-accent-solid-hover': '#41794b',
                '--cp-accent-solid-pressed': '#3c7045',
                '--cp-accent-on-solid': '#ffffff',
                '--cp-accent-text': '#84c890',
            },
        };
        for (const theme of THEMES) {
            for (const [token, hex] of Object.entries(EXPECTED[theme])) {
                expect(distance(hexOf(theme, token), hex), `${theme} ${token}`).toBeLessThanOrEqual(
                    1,
                );
            }
        }
    });

    test('the nav ground is the card surface; the selected nav pill is the accent surface (grass-3)', () => {
        const declarations = componentDeclarations(TOKENS_CSS);
        expect(declarations.get('--cp-nav-surface')).toBe('var(--cp-surface-card)');
        expect(declarations.get('--cp-nav-highlight')).toBe('var(--cp-accent-surface)');
        expect(roleDeclarations(TOKENS_CSS).get('--cp-accent-surface')).toBe('var(--grass-3)');
        for (const theme of THEMES) {
            expect(hexOf(theme, '--cp-nav-surface')).toBe(hexOf(theme, '--cp-surface-card'));
            expect(hexOf(theme, '--cp-nav-highlight')).toBe(RADIX_HEX[theme].get('--grass-3'));
        }
    });

    test('BRAND_COLORS PWA colours are the page surface: light olive-3, dark olive-1', () => {
        expect(BRAND_COLORS.pwaThemeColor).toBe(hexOf('light', '--cp-surface-page'));
        expect(BRAND_COLORS.pwaThemeColorDark).toBe(hexOf('dark', '--cp-surface-page'));
        expect(BRAND_COLORS.pwaBackgroundColor).toBe(BRAND_COLORS.pwaThemeColor);
        expect([BRAND_COLORS.pwaThemeColor, BRAND_COLORS.pwaThemeColorDark]).toEqual([
            '#eff1ef',
            '#111210',
        ]);
    });

    test('negative: a muted mix of an alpha step, not with olive-11 or at 0/100 %, and a darkened undeclared token are reported', () => {
        const css = `:root {
            --cp-a: var(--grass-11);
            --cp-muted: color-mix(in srgb, var(--grass-11) 80%, var(--olive-11));
            --cp-darker: color-mix(in srgb, var(--cp-a), black 10%);
            --cp-muted-alpha: color-mix(in srgb, var(--grass-a11) 80%, var(--olive-11));
            --cp-darker-missing: color-mix(in srgb, var(--cp-missing), black 10%);
            --cp-muted-white: color-mix(in srgb, var(--grass-11) 80%, white);
            --cp-muted-grass: color-mix(in srgb, var(--green-11) 80%, var(--grass-11));
            --cp-muted-full: color-mix(in srgb, var(--green-11) 100%, var(--olive-11));
            --cp-muted-zero: color-mix(in srgb, var(--green-11) 0%, var(--olive-11));
        }`;
        expect(tokenViolations(css)).toEqual([
            '--cp-muted-alpha: not a scale step color-mix(in srgb, var(--grass-a11) 80%, var(--olive-11))',
            '--cp-darker-missing: --cp-missing (not declared)',
            '--cp-muted-white: not a scale step color-mix(in srgb, var(--grass-11) 80%, white)',
            '--cp-muted-grass: not a scale step color-mix(in srgb, var(--green-11) 80%, var(--grass-11))',
            '--cp-muted-full: not a scale step color-mix(in srgb, var(--green-11) 100%, var(--olive-11))',
            '--cp-muted-zero: not a scale step color-mix(in srgb, var(--green-11) 0%, var(--olive-11))',
        ]);
        expect(tokenScales(css, '--cp-muted')).toEqual(['grass']);
        expect(tokenScales(css, '--cp-darker')).toEqual(['grass']);
    });

    // #1129: the muted owed green is the base of --cp-debt-owed, not a role for UI code.
    test('--cp-debt-owed-muted is not used outside packages/tokens', () => {
        expect(mutedDebtUses(nonTokenSources())).toEqual([]);
    });

    test('negative: a source using --cp-debt-owed-muted is reported, --cp-debt-owed is not', () => {
        expect(
            mutedDebtUses([
                { path: 'a.module.css', text: '.a { color: var(--cp-debt-owed-muted); }' },
                { path: 'b.tsx', text: "const color = 'var(--cp-debt-owed-muted)';" },
                { path: 'c.module.css', text: '.c { color: var(--cp-debt-owed); }' },
                { path: 'd.module.css', text: '.d { color: var(--cp-debt-owed-muted-x); }' },
            ]),
        ).toEqual(['a.module.css', 'b.tsx']);
    });

    // #1129: a darkened token that reaches itself again throws instead of recursing forever.
    test('negative: a reference cycle through darkened tokens throws, naming the tokens in order', () => {
        const css = `:root {
    --cp-a: color-mix(in srgb, var(--cp-b), black 8%);
    --cp-b: color-mix(in srgb, var(--cp-a), black 8%);
    --cp-self: color-mix(in srgb, var(--cp-self), black 8%);
    --cp-x: var(--grass-9);
}
.dark, .dark-theme {
    --cp-x: color-mix(in srgb, var(--cp-y), black 8%);
    --cp-y: color-mix(in srgb, var(--cp-x), black 8%);
}`;
        expect(() => scaleStep(css, '--cp-a')).toThrow(
            'token reference cycle: --cp-a -> --cp-b -> --cp-a',
        );
        expect(() => scaleStep(css, '--cp-self')).toThrow(
            'token reference cycle: --cp-self -> --cp-self',
        );
        expect(() => tokenScales(css, '--cp-a')).toThrow(
            'token reference cycle: --cp-a -> --cp-b -> --cp-a',
        );
        expect(() => tokenScales(css, '--cp-x')).toThrow(
            'token reference cycle: --cp-x -> --cp-y -> --cp-x',
        );
        // Without a seed the path starts at the first token followed.
        const declarations = mainDeclarations(css);
        expect(() => valueScaleStep(declarations.get('--cp-a') ?? '', declarations)).toThrow(
            /cycle.*--cp-b.*--cp-a.*--cp-b/,
        );
    });

    test('a chain of darkened tokens without a cycle resolves to its scale step', () => {
        const css = `:root {
    --cp-a: color-mix(in srgb, var(--cp-b), black 8%);
    --cp-b: color-mix(in srgb, var(--cp-c), black 8%);
    --cp-c: color-mix(in srgb, var(--green-11) 65%, var(--olive-11));
}`;
        expect(scaleStep(css, '--cp-a')).toEqual(['green', '--green-11']);
        expect(tokenScales(css, '--cp-a')).toEqual(['green']);
    });
});

describe('6. #1034 layout, type and removed tokens', () => {
    test('T4 heights and T6/display type sizes', () => {
        const main = mainDeclarations(TOKENS_CSS);
        expect(
            Object.fromEntries(
                [
                    'control-height',
                    'control-height-sm',
                    'row-height',
                    'row-height-2',
                    'bar-height',
                ].map(name => [name, main.get(`--cp-${name}`)]),
            ),
        ).toEqual({
            'control-height': '48px',
            'control-height-sm': '36px',
            'row-height': '48px',
            'row-height-2': '64px',
            'bar-height': '56px',
        });
        const fromMd = new Map(
            cpEntries(
                new RegExp(`@media \\(min-width: ${BREAKPOINTS.md}px\\) \\{([^}]*)\\}`).exec(
                    stripComments(TOKENS_CSS),
                )?.[1] ?? '',
            ),
        );
        const size = (role: string, map: Map<string, string>): string =>
            `${map.get(`--cp-font-size-${role}`)}/${map.get(`--cp-line-height-${role}`)}`;
        expect(size('amount-input', main)).toBe('40px/48px');
        expect(size('display-lg', main)).toBe('44px/52px');
        expect(size('display-lg', fromMd)).toBe('72px/84px');
        expect(size('display-md', main)).toBe('32px/36px');
        expect(size('display-md', fromMd)).toBe('48px/56px');
    });

    test('T5: disabled is the real fill at --cp-opacity-disabled, no disabled colour roles', () => {
        const names = [...mainDeclarations(TOKENS_CSS).keys()];
        expect(mainDeclarations(TOKENS_CSS).get('--cp-opacity-disabled')).toBe('0.4');
        expect(names.filter(name => /disabled/.test(name))).toEqual(['--cp-opacity-disabled']);
    });

    test('T7: --cp-shadow-card and --cp-fab-border* are gone, from tokens.css and the apps', () => {
        const removed = /--cp-(?:shadow-card|fab-border)/;
        expect([...mainDeclarations(TOKENS_CSS).keys()].filter(name => removed.test(name))).toEqual(
            [],
        );
        expect(appSources().filter(source => removed.test(source))).toEqual([]);
    });

    test('--cp-brand-primary stays grass-9', () => {
        expect(mainDeclarations(TOKENS_CSS).get('--cp-brand-primary')).toBe('var(--grass-9)');
        expect(darkDeclarations(TOKENS_CSS).has('--cp-brand-primary')).toBe(false);
    });
});

describe('7. #763 mascot illustrations (#1059)', () => {
    const ILLUSTRATIONS_DIR = join(ASSETS_DIR, 'illustrations');
    const MAX_BYTES = 6144;
    // #1060: the default group covers are 4:1 bands with a tighter budget.
    const COVER_MAX_BYTES = 4096;
    const files = readdirSync(ILLUSTRATIONS_DIR).filter(file => file.endsWith('.svg'));
    const isCover = (file: string): boolean => file.startsWith('cover-');
    const declared = mainDeclarations(TOKENS_CSS);

    test('the folder holds the shipped files', () => {
        expect(files).toEqual(
            expect.arrayContaining([
                'illus-cast-dashboard.svg',
                'illus-cast-invite.svg',
                'illus-cast-welcome.svg',
            ]),
        );
    });

    test('#1060 the six default group covers, one per group type', () => {
        expect(files.filter(isCover).sort()).toEqual([
            'cover-couple.svg',
            'cover-event.svg',
            'cover-flatmates.svg',
            'cover-other.svg',
            'cover-teams.svg',
            'cover-trip.svg',
        ]);
    });

    test.each(files)('%s: small, decorative, tokens only, no heavy elements', file => {
        const source = read(join(ILLUSTRATIONS_DIR, file));
        const cover = isCover(file);
        expect(Buffer.byteLength(source, 'utf8')).toBeLessThanOrEqual(
            cover ? COVER_MAX_BYTES : MAX_BYTES,
        );
        expect(source).toMatch(/<svg\b[^>]*\saria-hidden="true"/);
        expect(source).toMatch(
            cover ? /<svg\b[^>]*\sviewBox="0 0 480 120"/ : /<svg\b[^>]*\sviewBox="0 0 240 180"/,
        );
        expect(source.match(/#[0-9a-f]{3,8}\b/gi) ?? []).toEqual([]);
        expect(source.match(/\b(?:rgba?|hsla?)\(/gi) ?? []).toEqual([]);
        expect(source).toMatch(/<svg\b[^>]*\sfocusable="false"/);
        expect(
            source.match(/<(?:mask|filter|text|image|use|style|script|foreignObject)\b/g) ?? [],
        ).toEqual([]);
        // svgr inlines the file into the page: no inline CSS or event handlers.
        expect(source.match(/\s(?:style|on[a-z]+)=/g) ?? []).toEqual([]);
        // Every paint is a --cp-* role or none: no named colours or currentColor.
        const paints = [
            ...source.matchAll(/\s(?:fill|stroke|stop-color|flood-color|color)="([^"]*)"/g),
        ].map(m => m[1]);
        expect(
            paints.filter(value => !/^(?:none|var\(--cp-[a-z0-9-]+\))$/.test(value ?? '')),
        ).toEqual([]);
        const used = [...new Set([...source.matchAll(/var\((--[a-z0-9-]+)\)/g)].map(m => m[1]))];
        expect(used.length).toBeGreaterThan(0);
        expect(used.filter(name => !name?.startsWith('--cp-'))).toEqual([]);
        expect(used.filter(name => name !== undefined && !declared.has(name))).toEqual([]);
    });

    test('the --cp-illus-* art tokens keep the daylight cast in dark', () => {
        const dark = darkDeclarations(TOKENS_CSS);
        expect(
            Object.fromEntries(
                ['line', 'face', 'friend', 'tongue'].map(name => [
                    name,
                    [declared.get(`--cp-illus-${name}`), dark.get(`--cp-illus-${name}`)],
                ]),
            ),
        ).toEqual({
            line: ['var(--cp-accent-text)', 'var(--cp-brand-primary)'],
            face: ['var(--cp-accent-text)', 'var(--cp-accent-surface-strong)'],
            friend: ['var(--cp-surface-card)', 'var(--cp-text-primary)'],
            tongue: ['var(--cp-avatar-red-surface)', 'var(--cp-avatar-red-text)'],
        });
    });
});
