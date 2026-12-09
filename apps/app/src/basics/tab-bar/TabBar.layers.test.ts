// DSH-024, #1253: the bottom tab bar (the phone and tablet primary navigation) is always on top of
// the page. The group tabs strip (sticky, raised) and the pinned primaries above the bar (fixed or
// sticky, raised) were painted over it because the bar sat on content (0). jsdom does not paint,
// so the stacking rule is guarded as text: the bar's layer is above every layer an in-page rule
// uses. Read raw: the app's vitest turns a plain `.module.css` import into a class proxy.
import tokensCss from '@chipin/tokens/tokens.css?raw';
import { describe, expect, test } from 'vitest';

import tabBarCss from './TabBar.module.css?raw';

// Every app stylesheet, keyed from `src/` (`basics/tab-bar/TabBar.module.css`).
const MODULE_CSS = Object.fromEntries(
    Object.entries(
        import.meta.glob<string>('/src/**/*.module.css', {
            query: '?raw',
            import: 'default',
            eager: true,
        }),
    ).map(([path, css]) => [path.replace(/^\/src\//, ''), css]),
);
const TAB_BAR_CSS = 'basics/tab-bar/TabBar.module.css';

/**
 * Rendered outside the root theme's `z-index: 0` stacking context, so their layer is not compared
 * with the tab bar: the overlays and Radix poppers portal to `<body>`, the top layer to the app
 * root container (app/router/TopLayer).
 */
const OUTSIDE_ROOT_THEME = new Set([
    'basics/overlays/Overlay.module.css',
    'basics/overlays/Menu.module.css',
    'basics/overlays/Tooltip.module.css',
    'components/offline-status/OfflineStatus.module.css',
    'app/pwa/UpdateRequiredScreen.module.css',
]);

/** The integer a `--cp-z-*` token resolves to, following `var(--cp-z-*)` aliases. */
const zToken = (name: string, seen: string[] = []): number => {
    expect(seen, `--cp-z-${name} alias cycle`).not.toContain(name);
    const value = new RegExp(`--cp-z-${name}:\\s*([^;]+);`).exec(tokensCss)?.[1]?.trim();

    expect(value, `--cp-z-${name} in tokens.css`).toBeDefined();
    const alias = /^var\(--cp-z-([a-z]+)\)$/.exec(value ?? '')?.[1];

    return alias === undefined ? Number(value) : zToken(alias, [...seen, name]);
};

/** The integer of a `z-index` value: a `--cp-z-*` token or a literal. */
const zIndexValue = (value: string): number => {
    const token = /^var\(--cp-z-([a-z]+)\)$/.exec(value)?.[1];

    return token === undefined ? Number(value) : zToken(token);
};

describe('DSH-024 #1253: the tab bar is on top of the page', () => {
    test('the tab bar sits on the nav layer, above raised', () => {
        const rootRule = /(?:^|\n)\.root\s*\{([^}]*)\}/.exec(tabBarCss)?.[1] ?? '';

        expect(/z-index:\s*([^;]+);/.exec(rootRule)?.[1]?.trim()).toBe('var(--cp-z-nav)');
        expect(zToken('nav')).toBeGreaterThan(zToken('raised'));
    });

    test('no in-page rule (sticky tabs, pinned primaries, top bars) reaches the nav layer', () => {
        const nav = zToken('nav');
        const files = Object.keys(MODULE_CSS);

        expect(files).toContain(TAB_BAR_CSS);
        const offenders = files.flatMap(file => {
            if (file === TAB_BAR_CSS || OUTSIDE_ROOT_THEME.has(file)) {
                return [];
            }
            const css = (MODULE_CSS[file] ?? '').replace(/\/\*[\s\S]*?\*\//g, '');

            return [...css.matchAll(/z-index:\s*([^;]+);/g)]
                .map(([, value = '']) => value.trim())
                .filter(value => !(zIndexValue(value) < nav))
                .map(value => `${file}: z-index ${value}`);
        });

        expect(offenders).toEqual([]);
    });
});
