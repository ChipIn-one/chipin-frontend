const RADIX_BREAKPOINTS = {
    xs: 520,
    sm: 768,
    // Radix `lg` (@radix-ui/themes breakpoints.css): the desktop page layouts (#1098) start here
    // (the app sidebar already shows from Radix `md`, 1024, #1145).
    lg: 1280,
} as const;

const MEDIA_QUERIES = {
    fromXs: `(min-width: ${RADIX_BREAKPOINTS.xs}px)`,
    belowSm: `(max-width: ${RADIX_BREAKPOINTS.sm - 1}px)`,
    fromLg: `(min-width: ${RADIX_BREAKPOINTS.lg}px)`,
} as const;

export { MEDIA_QUERIES };
