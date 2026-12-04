import { describe, expect, it } from 'vitest'
import type { App } from '../runtime/index'
import { createRenderer } from '../runtime/server'

const app = (entries: ReturnType<App['sitemap']>, sitemapSize?: number) =>
  createRenderer({ site: {} as App['site'], routes: [], shell: ({ children }) => children, sitemap: () => entries, sitemapSize, disallow: [] } as App)
const origin = 'https://site.com'

describe('sitemap', () => {
  it('lastmod ve görselleri yazar; changefreq/priority yazmaz', () => {
    const xml = app([{ path: '/a', lastmod: '2026-11-03', images: ['/a.webp'] }, { path: '/b' }]).sitemap(origin)!
    expect(xml).toContain('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"')
    expect(xml).toContain('<loc>https://site.com/a</loc>\n    <lastmod>2026-11-03</lastmod>\n    <image:image><image:loc>https://site.com/a.webp</image:loc></image:image>')
    expect(xml).not.toMatch(/changefreq|priority/)
  })

  it('sınır aşılınca dizine dönüşür ve parçaları ayrı verir', () => {
    const site = app([{ path: '/a', lastmod: '2026-11-03' }, { path: '/b', lastmod: '2026-11-09' }, { path: '/c' }], 2)
    const index = site.sitemap(origin)!
    expect(index).toContain('<sitemapindex')
    expect(index).toContain('<loc>https://site.com/sitemap-1.xml</loc>\n    <lastmod>2026-11-09</lastmod>')
    expect(index).toContain('<loc>https://site.com/sitemap-2.xml</loc>\n  </sitemap>')
    expect(site.sitemap(origin, 2)).toContain('<loc>https://site.com/c</loc>')
    expect(site.sitemap(origin, 3)).toBeUndefined()
  })

  it('tek dosyaya sığıyorsa parça adresi yoktur', () => {
    expect(app([{ path: '/a' }]).sitemap(origin, 1)).toBeUndefined()
  })
})
