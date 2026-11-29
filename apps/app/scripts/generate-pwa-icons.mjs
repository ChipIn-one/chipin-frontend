// `npm run icons:generate` (spec 05 §6, #1037): the PWA icons are drawn from the brand assets of
// @chipin/tokens and written to the app `public/`. Each source has its own preset
// (`PWA_ICON_SETS` in `pwa-assets.config.ts`): the green app tile gives the PWA and maskable icons,
// the apple tile the apple-touch-icon. The `pwa-assets-generator` CLI always writes next to the
// source image (it would write into `packages/tokens/assets/`) and uses one preset for every image,
// so this script calls the generator API once per source with an explicit output folder.
// favicon.ico holds several sizes (the generator writes one), so sharp renders the small-master
// favicon at each size and sharp-ico packs them.
import { readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { generateAssets } from '@vite-pwa/assets-generator/api/generate-assets';
import { instructions } from '@vite-pwa/assets-generator/api/instructions';
import sharp from 'sharp';
import { encode } from 'sharp-ico';

import pwaAssetsConfig, {
    PWA_FAVICON_SIZES,
    PWA_FAVICON_SOURCE,
    PWA_ICON_SETS,
    PWA_ICONS_OUT_DIR,
} from '../pwa-assets.config.ts';

/**
 * Renders the favicon source at each size and packs the PNGs into one ICO.
 * @param {string} [source] the SVG to render
 * @param {readonly number[]} [sizes] the square sizes inside the ICO
 * @returns {Promise<Buffer>} the ICO file
 */
export const renderFaviconIco = async (source = PWA_FAVICON_SOURCE, sizes = PWA_FAVICON_SIZES) => {
    const svg = await readFile(source);
    const pngs = await Promise.all(
        sizes.map(size =>
            sharp(svg)
                .resize(size, size, { fit: 'contain', background: 'transparent' })
                .png()
                .toBuffer(),
        ),
    );
    return encode(pngs);
};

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
    const faviconIco = join(outDir, 'favicon.ico');
    await writeFile(faviconIco, await renderFaviconIco());
    console.log(`Generated ICO file: ${faviconIco}`);
    return outDir;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const [outDir] = process.argv.slice(2);
    await generatePwaIcons(outDir ? { outDir } : {});
}
