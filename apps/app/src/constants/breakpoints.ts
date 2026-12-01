const RADIX_BREAKPOINTS = {
    xs: 520,
    sm: 768,
    // Radix `lg` (@radix-ui/themes breakpoints.css): the app sidebar (AppSidebar) shows from here.
    lg: 1280,
} as const;

const MEDIA_QUERIES = {
    fromXs: `(min-width: ${RADIX_BREAKPOINTS.xs}px)`,
    belowSm: `(max-width: ${RADIX_BREAKPOINTS.sm - 1}px)`,
    fromLg: `(min-width: ${RADIX_BREAKPOINTS.lg}px)`,
} as const;

export { MEDIA_QUERIES };
