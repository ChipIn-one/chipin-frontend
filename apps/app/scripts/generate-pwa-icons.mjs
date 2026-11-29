// `npm run icons:generate` (spec 05 §6, #1037): the PWA icons are drawn from the brand assets of
// @chipin/tokens and written to the app `public/`. Each source has its own preset
// (`PWA_ICON_SETS` in `pwa-assets.config.ts`): the green app tile gives the PWA and maskable icons,
// the apple tile the apple-touch-icon, the small-master favicon favicon.ico. The
// `pwa-assets-generator` CLI always writes next to the source image (it would write into
// `packages/tokens/assets/`) and uses one preset for every image, so this script calls the
// generator API once per source with an explicit output folder.
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

import { generateAssets } from '@vite-pwa/assets-generator/api/generate-assets';
import { instructions } from '@vite-pwa/assets-generator/api/instructions';

import pwaAssetsConfig, { PWA_ICON_SETS, PWA_ICONS_OUT_DIR } from '../pwa-assets.config.ts';

/**
 * Generates the PWA icons; returns the folder they were written to.
 * @param {{ sets?: typeof PWA_ICON_SETS, outDir?: string }} [options] the sources with their
 *   presets and the output folder
 * @returns {Promise<string>}
 */
export const generatePwaIcons = async ({
    sets = PWA_ICON_SETS,
    outDir = PWA_ICONS_OUT_DIR,
} = {}) => {
    for (const { image, preset } of sets) {
        const instruction = await instructions({
            imageResolver: () => readFile(image),
            imageName: image,
            originalName: basename(image),
            preset,
            faviconPreset: pwaAssetsConfig.headLinkOptions?.preset,
            htmlLinks: { xhtml: false, includeId: false },
            basePath: '/',
            resolveSvgName: name => basename(name),
        });
        await generateAssets(instruction, true, outDir, message => console.log(message));
    }
    return outDir;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const [outDir] = process.argv.slice(2);
    await generatePwaIcons(outDir ? { outDir } : {});
}
