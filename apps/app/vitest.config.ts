import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { configDefaults, defineConfig } from 'vitest/config';

import { resolveAppVersion } from '../../scripts/version-resolver.mjs';

const appVersion = resolveAppVersion();

export default defineConfig({
    define: {
        __APP_VERSION__: JSON.stringify(appVersion),
    },
    plugins: [react()],
    resolve: {
        tsconfigPaths: true,
        alias: {
            // Only a build with VitePWA provides it (spec 04 §2.11, `ServiceWorkerManager`).
            'virtual:pwa-register/react': fileURLToPath(
                new URL('./src/test/virtualPwaRegisterReact.ts', import.meta.url),
            ),
        },
    },
    test: {
        environment: 'jsdom',
        setupFiles: ['./src/test/setup.ts'],
        // Playwright specs run only through `npm run test:e2e` (playwright.config.ts); the pure
        // e2e support modules keep their `*.test.ts` unit tests here.
        exclude: [...configDefaults.exclude, 'e2e/**/*.spec.ts'],
        // CSS stays stubbed in tests; only an explicit `?raw` import reads a stylesheet's source
        // (the breakpoint rules jsdom cannot evaluate, DSH-024).
        css: { include: [/\.css\?raw$/] },
        clearMocks: true,
        restoreMocks: true,
    },
});
