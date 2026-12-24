import { defineConfig } from 'vite';

// Link previews need full addresses. Vercel gives the public one at build time; SITE_URL can override it.
const host = process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
const site = host?.replace(/\/$/, '');
const tag = (attrs) => ({ tag: 'meta', attrs, injectTo: 'head' });

export default defineConfig({
  plugins: [{
    name: 'share-card',
    transformIndexHtml: () => (site ? [
      { tag: 'link', attrs: { rel: 'canonical', href: `${site}/` }, injectTo: 'head' },
      tag({ property: 'og:url', content: `${site}/` }), tag({ property: 'og:image', content: `${site}/og.jpg` }),
      tag({ property: 'og:image:width', content: '1200' }), tag({ property: 'og:image:height', content: '630' }),
      tag({ property: 'og:image:alt', content: 'On 14 March 1998 at 9:30 pm this was the sky over Tashkent' }), tag({ name: 'twitter:card', content: 'summary_large_image' }),
    ] : []),
  }],
});
