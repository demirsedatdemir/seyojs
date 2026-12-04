# SeyoJs

English · [Türkçe](README.tr.md)

A React framework built for SEO. Every page is rendered to HTML on the server, and everything a search engine
needs (title, description, canonical, structured data, status codes, sitemap, product feed) is part of the
framework and is audited before you ship.

React 19 · Vite 8 · react-router 8 · Node.js 22+

## What you get

- **Server rendering + hydration**: content arrives in the HTML, then the page becomes interactive.
- **Data loaders**: fetch from your backend on the server before rendering; client navigations request only the data.
- **One SEO function per page**: title, description, canonical, Open Graph, JSON-LD, hreflang, 404/410, 301.
- **`seyo check`**: crawls the built site and audits it against Google's published rules; errors fail the build pipeline.
- **Sitemap** with `lastmod` and images, turning into a sitemap index past 25,000 URLs. **robots.txt**.
- **Google Merchant product feed** and **IndexNow** notifications.
- **Page cache**: in memory, time based, stale-while-revalidate, ETag/304, purge endpoint.
- **Speed**: per-page code splitting, preloading only what a page needs, font preloading, brotli/gzip,
  link prefetching, `Link` headers (103 Early Hints behind a CDN).
- **Measurement**: real-user Core Web Vitals (75th percentile) and a crawl log of search engine bots.
- **Staging protection**: one setting makes the whole site `noindex`.

## Getting started

```bash
mkdir my-site && cd my-site
npx github:demirsedatdemir/seyojs init
npm install
npm run dev        # http://localhost:5173
```

To add it to an existing project: `npm install github:demirsedatdemir/seyojs`, then `npx seyo init`
(it never overwrites existing files, it only creates the missing ones).

```bash
npm run build      # type check + build
npm start          # production server, http://localhost:3000
npm run seo        # build + SEO audit
```

## Minimal example

```tsx
// src/app.tsx
import { createPages, defineApp, seo } from 'seyojs'
import Layout from './components/Layout'
import Home from './pages/Home'

const page = createPages(import.meta.glob(['./pages/*.tsx', '!./pages/Home.tsx']))

export default defineApp({
  site: { name: 'My Site', title: 'My Site — tagline', description: '…', lang: 'en', locale: 'en_US', themeColor: '#fff' },
  shell: ({ children }) => <>{children}</>,
  routes: [
    {
      element: <Layout />,
      children: [
        { index: true, element: <Home />, ...seo(() => ({})) },
        // `load` runs on the server before rendering; the page reads it with useData(), the SEO function with `data`
        { path: 'product/:slug', ...page('pages/Product', { load: ({ params }) => api.product(params.slug), seo: ({ data }) => ({ title: data.title }) }) },
        { path: '*', ...page('pages/NotFound', { seo: () => ({ title: 'Not found', status: 404, noindex: true }) }) },
      ],
    },
  ],
  sitemap: () => [{ path: '/' }],
  disallow: ['/__seyo/'],
})
```

## Documentation

The detailed documentation is currently written in Turkish, as are code comments and CLI messages.

| | |
|---|---|
| [Rules and workflow](skills/seyojs/SKILL.md) | Project layout, adding pages, the rules to follow, known limits |
| [API reference](skills/seyojs/reference.md) | `defineApp`, `Seo` fields, configuration, server endpoints, audit rules |
| [Recipes](skills/seyojs/recipes.md) | 404/410/301, pagination and filters, structured data, images, caching |

## Using it with AI assistants

The documentation doubles as a **Claude skill** (`skills/seyojs/`). `seyo init` installs it into the project's
`.claude/skills/seyojs` folder, so Claude Code knows SeyoJs's rules in that project without being told.

- Install or update it in an existing project: `npx seyo skill`
- Make it available in all your projects: `cp -R node_modules/seyojs/skills/seyojs ~/.claude/skills/`
- Other assistants: see [AGENTS.md](AGENTS.md) and [llms.txt](llms.txt)

## Known limits

- **No built-in way to write data** (forms, cart updates): call your backend from the browser, then navigate to refresh the page's data.
- The cache, speed measurements and crawl log live in the memory of a single process.
- No streaming rendering, server components or middleware.

## Development

```bash
npm install
npm run check      # type check + tests
```

`runtime/` runs in the browser and on the server (TypeScript, compiled by Vite), `lib/` is the server and CLI
(plain Node.js), `template/` is the starter project, `skills/` is the documentation.

## License

[MIT](LICENSE)
