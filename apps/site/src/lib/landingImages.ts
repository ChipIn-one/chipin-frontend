// The self-hosted images of the home page (#217): WebP under public/landing/, served from the site's
// own origin (CSP `img-src 'self'`), each with its intrinsic size for the `<img>` width and height.
// Sources: the hero is Pexels 1049317 by Helena Lopes (Pexels License), cropped to 2400x1326 with
// the fourth person cut out; the avatars are the real members' own photos (#858), 128 px squares.

const HERO = {
    src: '/landing/hero-1200.webp',
    srcset: '/landing/hero-1200.webp 1200w, /landing/hero-2400.webp 2400w',
    width: 1200,
    height: 663,
} as const;

/** The member avatars; the names are the members' own Latin spellings in every language. */
const AVATARS = {
    den: '/landing/avatar-den.webp',
    michal: '/landing/avatar-michal.webp',
    aleh: '/landing/avatar-aleh.webp',
    superkeka: '/landing/avatar-superkeka.webp',
} as const;

const AVATAR_SIZE = 128;

/** A 1x1 transparent GIF (CSP `img-src data:`): the hero source of the layout that hides it. */
const BLANK_IMAGE =
    'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

type Member = keyof typeof AVATARS;

export { AVATAR_SIZE, AVATARS, BLANK_IMAGE, HERO };
export type { Member };
