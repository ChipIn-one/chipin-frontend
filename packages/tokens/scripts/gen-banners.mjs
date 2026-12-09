// #1043: generates the brand banners in packages/tokens/assets/banners (and the site OG image, a
// byte copy of og-light): lockup B (the mark, "Chip" + "In", "win-win" from the middle of "p"),
// with the text outlined from Inter 4.0 (SIL OFL 1.1), then renders the PNGs with sharp.
// A manual tool, not a build step; its two font packages are not repo dependencies.
//
// Usage (from the repo root):
//   npm i --no-save opentype.js@1.3.4 @fontsource/inter@5.1.0 && node packages/tokens/scripts/gen-banners.mjs .
//
// The layout copies the canvas components brand-Lockup.dc.html (align B) and brand-Banner.dc.html
// (screens canvas, page Brand, approved 2026-12-01, #1085):
// CSS px at canvas scale, times 2.5. The colours are read from src/theme.ts.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { inflateSync } from 'node:zlib';

const ROOT = resolve(process.argv[2] ?? '.');
const requireFromRoot = createRequire(join(ROOT, 'package.json'));
const opentype = requireFromRoot('opentype.js');
const sharp = requireFromRoot('sharp');
const FONT_DIR = join(requireFromRoot.resolve('@fontsource/inter/package.json'), '..', 'files');

// ---- Colours: the hex literals of BRAND_MARK_COLORS and BRAND_BANNER_COLORS in theme.ts.
const THEME_TS = readFileSync(join(ROOT, 'packages/tokens/src/theme.ts'), 'utf8');
const readConstant = (name, known = {}) => {
    const body = new RegExp(`export const ${name} = \\{([^}]*)\\}`).exec(THEME_TS)?.[1];
    if (!body) throw new Error(`${name} not found in theme.ts`);
    const entries = [...body.matchAll(/(\w+): ([^,\n]+),/g)].map(([, key, value]) => {
        const hex = /^'(#[0-9A-F]{6})'$/i.exec(value)?.[1];
        const ref = /^BRAND_MARK_COLORS\.(\w+)$/.exec(value)?.[1];
        const color = hex ?? (ref ? known[ref] : undefined);
        if (!color) throw new Error(`${name}.${key}: unsupported value ${value}`);
        return [key, color];
    });
    return Object.fromEntries(entries);
};
const MARK_COLORS = readConstant('BRAND_MARK_COLORS');
const BANNER_COLORS = readConstant('BRAND_BANNER_COLORS', MARK_COLORS);
const THEMES = {
    light: {
        bg: BANNER_COLORS.groundLight,
        chip: MARK_COLORS.ink,
        word: MARK_COLORS.green,
        sub: BANNER_COLORS.tagline,
        green: MARK_COLORS.green,
        gold: MARK_COLORS.gold,
    },
    dark: {
        bg: BANNER_COLORS.groundDark,
        chip: BANNER_COLORS.chipOnDark,
        word: MARK_COLORS.green,
        sub: BANNER_COLORS.taglineOnDark,
        green: MARK_COLORS.green,
        gold: MARK_COLORS.goldOnDark,
    },
};

// ---- GPOS pair kerning. opentype.js 1.3.4 skips Extension lookups (type 9), which hold most of
// Inter's kerning, so the `kern` lookups are read from the raw table here.
const readBuffer = path => {
    const buffer = readFileSync(path);
    return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
};
const tagAt = (view, at) =>
    String.fromCharCode(...[0, 1, 2, 3].map(offset => view.getUint8(at + offset)));
const woffTable = (buffer, wanted) => {
    const view = new DataView(buffer);
    for (let index = 0; index < view.getUint16(12); index++) {
        const entry = 44 + index * 20;
        if (tagAt(view, entry) !== wanted) continue;
        const offset = view.getUint32(entry + 4);
        const compressed = view.getUint32(entry + 8);
        const original = view.getUint32(entry + 12);
        const raw = new Uint8Array(buffer, offset, compressed);
        const data = compressed < original ? inflateSync(raw) : Buffer.from(raw);
        return new DataView(data.buffer, data.byteOffset, data.byteLength);
    }
    throw new Error(`no ${wanted} table`);
};
const hasBit = (flags, bit) => Math.floor(flags / 2 ** bit) % 2 === 1;
const valueSize = format => [...Array(8).keys()].filter(bit => hasBit(format, bit)).length * 2;
// XAdvance of a ValueRecord: after XPlacement and YPlacement when present.
const xAdvance = (view, at, format) =>
    hasBit(format, 2)
        ? view.getInt16(at + (hasBit(format, 0) ? 2 : 0) + (hasBit(format, 1) ? 2 : 0))
        : 0;
const coverageIndex = (view, at, glyph) => {
    const count = view.getUint16(at + 2);
    for (let index = 0; index < count; index++) {
        if (view.getUint16(at) === 1) {
            if (view.getUint16(at + 4 + index * 2) === glyph) return index;
            continue;
        }
        const range = at + 4 + index * 6;
        const start = view.getUint16(range);
        if (glyph >= start && glyph <= view.getUint16(range + 2)) {
            return view.getUint16(range + 4) + glyph - start;
        }
    }
    return -1;
};
const classOf = (view, at, glyph) => {
    if (view.getUint16(at) === 1) {
        const start = view.getUint16(at + 2);
        const count = view.getUint16(at + 4);
        return glyph >= start && glyph < start + count
            ? view.getUint16(at + 6 + (glyph - start) * 2)
            : 0;
    }
    for (let index = 0; index < view.getUint16(at + 2); index++) {
        const range = at + 4 + index * 6;
        if (glyph >= view.getUint16(range) && glyph <= view.getUint16(range + 2)) {
            return view.getUint16(range + 4);
        }
    }
    return 0;
};
// A PairPos subtable: undefined when it does not apply, else the XAdvance of the first glyph.
const pairPos = (view, at, left, right) => {
    const coverage = coverageIndex(view, at + view.getUint16(at + 2), left);
    if (coverage < 0) return undefined;
    const format1 = view.getUint16(at + 4);
    const recordSize = valueSize(format1) + valueSize(view.getUint16(at + 6));
    if (view.getUint16(at) === 1) {
        const set = at + view.getUint16(at + 10 + coverage * 2);
        for (let index = 0; index < view.getUint16(set); index++) {
            const record = set + 2 + index * (2 + recordSize);
            if (view.getUint16(record) === right) return xAdvance(view, record + 2, format1);
        }
        return undefined;
    }
    const class1 = classOf(view, at + view.getUint16(at + 8), left);
    const class2 = classOf(view, at + view.getUint16(at + 10), right);
    const record = at + 16 + (class1 * view.getUint16(at + 14) + class2) * recordSize;
    return xAdvance(view, record, format1);
};
const kerner = buffer => {
    const gpos = woffTable(buffer, 'GPOS');
    const featureList = gpos.getUint16(6);
    const lookupList = gpos.getUint16(8);
    const lookups = new Set();
    for (let index = 0; index < gpos.getUint16(featureList); index++) {
        const record = featureList + 2 + index * 6;
        if (tagAt(gpos, record) !== 'kern') continue;
        const feature = featureList + gpos.getUint16(record + 4);
        for (let item = 0; item < gpos.getUint16(feature + 2); item++) {
            lookups.add(gpos.getUint16(feature + 4 + item * 2));
        }
    }
    const subtables = [...lookups]
        .sort((a, b) => a - b)
        .map(index => {
            const lookup = lookupList + gpos.getUint16(lookupList + 2 + index * 2);
            const type = gpos.getUint16(lookup);
            return Array.from({ length: gpos.getUint16(lookup + 4) }, (_, item) => {
                const at = lookup + gpos.getUint16(lookup + 6 + item * 2);
                if (type !== 9) return { type, at };
                return { type: gpos.getUint16(at + 2), at: at + gpos.getUint32(at + 4) };
            }).filter(subtable => subtable.type === 2);
        });
    // Within a lookup the first subtable that applies wins; the lookups add up.
    return (left, right) =>
        subtables.reduce((sum, lookup) => {
            for (const { at } of lookup) {
                const value = pairPos(gpos, at, left, right);
                if (value !== undefined) return sum + value;
            }
            return sum;
        }, 0);
};

const loadFont = weight => {
    const buffer = readBuffer(join(FONT_DIR, `inter-latin-${weight}-normal.woff`));
    return { font: opentype.parse(buffer), kern: kerner(buffer) };
};
const BOLD = loadFont(700);
const SEMIBOLD = loadFont(600);

// One CSS inline span from its box left and baseline: letter spacing after every glyph (the last
// too), kerning only inside the span. Returns the outlined path and the box width.
const span = ({ font, kern }, text, x, baseline, size, letterSpacing) => {
    const scale = size / font.unitsPerEm;
    const glyphs = font.stringToGlyphs(text);
    const path = new opentype.Path();
    let pen = x;
    glyphs.forEach((glyph, index) => {
        path.extend(glyph.getPath(pen, baseline, size));
        pen += glyph.advanceWidth * scale + letterSpacing;
        const next = glyphs[index + 1];
        if (next) pen += kern(glyph.index, next.index) * scale;
    });
    return { d: path.toPathData(2), width: pen - x };
};
// The baseline in a CSS line box (hhea metrics, as browsers use them).
const baselineIn = ({ font }, top, lineHeight, size) => {
    const { ascender, descender } = font.tables.hhea;
    const scale = size / font.unitsPerEm;
    return top + (lineHeight - (ascender - descender) * scale) / 2 + ascender * scale;
};

const SCALE = 2.5;
const round2 = value => Math.round(value * 100) / 100;
const MARK = [
    'M41 19H75A9 9 0 0 1 75 37H41A9 9 0 0 1 41 19Z',
    'M25 41H53A9 9 0 0 1 53 59H25A9 9 0 0 1 25 41Z',
    'M41 63H75A9 9 0 0 1 75 81H41A9 9 0 0 1 41 63Z',
];
const SKEW = 'translate(8.4 0) skewX(-12)';

// brand-Lockup.dc.html, align B (px at `scale`, Math.round), times `scale`. The og card of #1038
// sets the lockup at its output size (fs 138, scale 1), as the i1038-OgCard board does.
const lockupSizes = (fs, scale = SCALE) => {
    const ms = Math.round(fs * 1.42);
    return {
        fs: fs * scale,
        tf: Math.round(fs * 0.36) * scale,
        ms: ms * scale,
        gap: Math.round(fs * 0.03) * scale,
        pt: Math.max(0, Math.round((ms - fs * 1.1) / 2)) * scale,
        // Row gap 0; the tagline is tucked up by its negative top margin.
        up: -Math.round(fs * 0.08) * scale,
    };
};

// Lockup B: the mark, then a grid of "Chi" | "p" | "In" (three CSS spans, so no kerning between
// them); "win-win" sits in the "p" column from its middle (margin-left 50%), with width 0, so it
// is not counted in the lockup width and the wordmark stays centred.
const lockup = (canvasFs, width, height, theme, scale) => {
    const size = lockupSizes(canvasFs, scale);
    const letterSpacing = -0.03 * size.fs;
    const chiWidth = span(BOLD, 'Chi', 0, 0, size.fs, letterSpacing).width;
    const pWidth = span(BOLD, 'p', 0, 0, size.fs, letterSpacing).width;
    const inWidth = span(BOLD, 'In', 0, 0, size.fs, letterSpacing).width;
    const boxWidth = size.ms + size.gap + chiWidth + pWidth + inWidth;
    const row1Height = 1.1 * size.fs;
    const row2Height = 1.2 * size.tf + size.up;
    const boxHeight = Math.max(size.ms, size.pt + row1Height + row2Height);
    const left = (width - boxWidth) / 2;
    const top = (height - boxHeight) / 2;
    const textX = left + size.ms + size.gap;
    const row1 = top + size.pt;
    const baseline1 = baselineIn(BOLD, row1, row1Height, size.fs);
    const row2 = row1 + row1Height + size.up;
    const baseline2 = baselineIn(SEMIBOLD, row2, 1.2 * size.tf, size.tf);
    const chi = span(BOLD, 'Chi', textX, baseline1, size.fs, letterSpacing);
    const p = span(BOLD, 'p', textX + chiWidth, baseline1, size.fs, letterSpacing);
    const inn = span(BOLD, 'In', textX + chiWidth + pWidth, baseline1, size.fs, letterSpacing);
    const taglineX = textX + chiWidth + pWidth / 2;
    const tagline = span(SEMIBOLD, 'win-win', taglineX, baseline2, size.tf, 0);
    return [
        `  <!-- Lockup B (#1043, #1085), centred on the wordmark: mark ${size.ms} px, gap ${size.gap}; "Chip" + "In" Inter Bold ${size.fs} px, letter-spacing ${round2(letterSpacing)}; "win-win" Inter SemiBold ${size.tf} px from the middle of "p" (x ${round2(taglineX)}), tucked up ${-size.up} px, not counted in the width. -->`,
        `  <svg x="${round2(left)}" y="${round2(top)}" width="${size.ms}" height="${size.ms}" viewBox="0 0 100 100">`,
        `    <g transform="${SKEW}">`,
        `      <path d="${MARK[0]}" fill="${theme.green}"/>`,
        `      <path d="${MARK[1]}" fill="${theme.gold}"/>`,
        `      <path d="${MARK[2]}" fill="${theme.green}"/>`,
        `    </g>`,
        `  </svg>`,
        `  <g id="wordmark">`,
        `    <path id="chip" fill="${theme.chip}" d="${chi.d}${p.d}"/>`,
        `    <path id="in" fill="${theme.word}" d="${inn.d}"/>`,
        `  </g>`,
        `  <path id="tagline" fill="${theme.sub}" d="${tagline.d}"/>`,
    ].join('\n');
};

const watermark = ({ x, y, size }, green) =>
    [
        `  <!-- Watermark: the mark, all pills green at 9% opacity, ${size} px, bleeding off the edge. -->`,
        `  <svg x="${round2(x)}" y="${round2(y)}" width="${size}" height="${size}" viewBox="0 0 100 100" opacity="0.09">`,
        `    <g transform="${SKEW}" fill="${green}">`,
        ...MARK.map(d => `      <path d="${d}"/>`),
        `    </g>`,
        `  </svg>`,
    ].join('\n');

// OG and X: palette PNG. Store: Google Play takes only JPEG or 24-bit PNG without alpha.
const PALETTE_PNG = '.png({compressionLevel:9,palette:true})';
const RGB_PNG = '.removeAlpha().png({compressionLevel:9})';
const oneLiner = (svg, png, options) =>
    `node -e "require('sharp')('${svg}')${options}.toFile('${png}')"`;
const render = (svg, png, options) => {
    const image = sharp(join(ROOT, svg));
    return (
        options === RGB_PNG
            ? image.removeAlpha().png({ compressionLevel: 9 })
            : image.png({ compressionLevel: 9, palette: true })
    ).toFile(join(ROOT, png));
};

const BANNERS = [
    {
        name: 'og',
        width: 1200,
        height: 630,
        // #1038 (owner 2026-12-09, brand +25 %): the i1038-OgCard board sets the lockup at fs 138
        // output px (was canvas 44 x 2.5 = 110) and the watermark at 780 px, right -200, bottom -244
        // (was brand-Banner.dc.html: right -64, bottom -78, size 250 canvas px x 2.5).
        fs: 138,
        scale: 1,
        mark: { size: 780, x: 1200 + 200 - 780, y: 630 + 244 - 780 },
        what: 'Open Graph image',
        png: PALETTE_PNG,
    },
    {
        name: 'x-header',
        width: 1500,
        height: 500,
        fs: 42,
        mark: { size: 550, x: -100, y: -150 },
        what: 'X (Twitter) header',
        png: PALETTE_PNG,
    },
    {
        name: 'store',
        width: 1024,
        height: 500,
        fs: 40,
        mark: undefined,
        what: 'Google Play feature graphic (24-bit PNG, no alpha)',
        png: RGB_PNG,
    },
];

const SITE_SVG = 'apps/site/src/assets/og-image.svg';
const SITE_PNG = 'apps/site/public/og-image.png';
const TEXT_NOTE = 'The text is outlined from Inter (SIL OFL 1.1), so every OS renders it the same.';
mkdirSync(join(ROOT, 'packages/tokens/assets/banners'), { recursive: true });
for (const banner of BANNERS) {
    for (const themeName of ['light', 'dark']) {
        const theme = THEMES[themeName];
        const file = `packages/tokens/assets/banners/${banner.name}-${themeName}`;
        const isSiteOg = banner.name === 'og' && themeName === 'light';
        const header = isSiteOg
            ? `<!-- Source of ${SITE_PNG} (#940, #1037, #1043, #1085, #1038); the same bytes as ${file}.svg (ogImage.test.ts). ${TEXT_NOTE} Regenerate the PNG from the repo root: ${oneLiner(SITE_SVG, SITE_PNG, banner.png)} -->`
            : `<!-- ${banner.what}, ${themeName} (#1043, #1085), ${banner.width}x${banner.height}. ${TEXT_NOTE} Regenerate the PNG from the repo root: ${oneLiner(`${file}.svg`, `${file}.png`, banner.png)} -->`;
        const source = [
            header,
            `<svg xmlns="http://www.w3.org/2000/svg" width="${banner.width}" height="${banner.height}" viewBox="0 0 ${banner.width} ${banner.height}">`,
            `  <!-- The "${banner.name}" ${themeName} banner of the Brand page (#1043, #1085): colours from BRAND_MARK_COLORS and BRAND_BANNER_COLORS in @chipin/tokens; the mark is packages/tokens/assets/logo.svg. -->`,
            `  <rect width="${banner.width}" height="${banner.height}" fill="${theme.bg}"/>`,
            ...(banner.mark ? [watermark(banner.mark, theme.green)] : []),
            lockup(banner.fs, banner.width, banner.height, theme, banner.scale),
            '</svg>',
            '',
        ].join('\n');
        writeFileSync(join(ROOT, `${file}.svg`), source);
        await render(`${file}.svg`, `${file}.png`, banner.png);
        if (isSiteOg) {
            writeFileSync(join(ROOT, SITE_SVG), source);
            await render(SITE_SVG, SITE_PNG, banner.png);
        }
    }
}
