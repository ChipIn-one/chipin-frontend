// The self-hosted images of the home page (#217): WebP under public/landing/, served from the site's
// own origin (CSP `img-src 'self'`), each with its intrinsic size for the `<img>` width and height.
// Sources: the hero is Pexels 1049317 by Helena Lopes (Pexels License), cropped to 2400x1326 with
// the fourth person cut out; the avatars are the real members' own photos (#858), 128 px squares.
// The situation photos (#1048), all Pexels License, cropped to 3:2 (1600x1067 and 800x533):
// trips = Pexels 7464537 by RDNE Stock project
// (https://www.pexels.com/photo/close-up-shot-of-friends-riding-a-car-7464537/); flatmates = Pexels
// 5146884 by cottonbro studio (https://www.pexels.com/photo/women-and-men-in-kitchen-5146884/);
// couples = Pexels 4569296 by cottonbro studio
// (https://www.pexels.com/photo/man-in-black-crew-neck-t-shirt-standing-beside-woman-in-white-crew-neck-t-shirt-4569296/);
// events = Pexels 8021313 by Thirdman
// (https://www.pexels.com/photo/a-man-in-maroon-polo-setting-up-the-griller-while-standing-beside-his-friends-8021313/).

const HERO = {
    src: '/landing/hero-1200.webp',
    srcset: '/landing/hero-1200.webp 1200w, /landing/hero-2400.webp 2400w',
    width: 1200,
    height: 663,
} as const;

const situationPhoto = (id: string) =>
    ({
        src: `/landing/use-${id}-800.webp`,
        srcset: `/landing/use-${id}-800.webp 800w, /landing/use-${id}-1600.webp 1600w`,
        width: 800,
        height: 533,
    }) as const;

/** The photo of each home page situation (PainRows.astro), as wide as its card at most. */
const USE_CASE_PHOTOS = {
    trips: situationPhoto('trips'),
    flatmates: situationPhoto('flatmates'),
    couples: situationPhoto('couples'),
    events: situationPhoto('events'),
} as const;

/** The photo's displayed width: the phone card, the tablet card, half a desktop row. */
const USE_CASE_PHOTO_SIZES = '(min-width: 1024px) 600px, calc(100vw - 72px)';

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

export { AVATAR_SIZE, AVATARS, BLANK_IMAGE, HERO, USE_CASE_PHOTO_SIZES, USE_CASE_PHOTOS };
export type { Member };
