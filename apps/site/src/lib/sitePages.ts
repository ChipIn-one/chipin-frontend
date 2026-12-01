// The site's own content pages next to the home page (#147, KB SITE-020, SITE-030, SITE-040,
// SITE-041): their slugs, shared by `src/pages/`, the footer, the home page links and the tests.
// Each one is a static Astro page per locale through BaseLayout, so it gets its canonical URL,
// hreflang alternates and sitemap entry like every other page; vercel.json redirects its
// trailing-slash form to the canonical one.

/** The use cases page: `/use-cases`, `/ru/use-cases`. */
const USE_CASES_SLUG = 'use-cases';

/** The comparison page: `/compare`, `/ru/compare`. */
const COMPARE_SLUG = 'compare';

export { COMPARE_SLUG, USE_CASES_SLUG };
