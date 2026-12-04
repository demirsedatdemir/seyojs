// SeyoJs — sunucu girişi: bir adres için hazır HTML, başlık etiketleri ve durum kodu üretir.
import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { escapeHtml, headOf, headToHtml } from './head'
import { resolve, Root, type App, type PageData } from './index'

export interface Rendered {
  status: number
  redirect?: string
  lang: string
  htmlClass: string
  themeColor: string
  icon?: string
  fonts: string[]
  head: string
  body: string
  modules: string[]
  /** Sunucu bu sayfayı önbelleğe alabilir mi? */
  cacheable: boolean
  /** Veri yükleyicilerin verisi; tarayıcıya HTML ile birlikte gönderilir */
  data: PageData
}

/** İsteğe özgü bilgi: veri yükleyicilere aktarılır */
export interface RenderContext {
  headers?: Record<string, string | undefined>
}

export function createRenderer(app: App) {
  return {
    async render(path: string, origin: string, context: RenderContext = {}): Promise<Rendered> {
      const url = new URL(path, origin)
      // Önce veri: SEO bilgisi (başlık, durum kodu, yönlendirme) veriye bağlı olabilir
      const data = await resolve(app, url, origin).load(context.headers)
      const found = resolve(app, url, origin, data)
      const base = {
        lang: app.site.lang,
        htmlClass: found.seo.htmlClass ?? '',
        themeColor: app.site.themeColor,
        icon: app.site.icon,
        fonts: app.site.preloadFonts ?? [],
        modules: found.modules,
        cacheable: found.seo.cache ?? !found.seo.noindex,
        data,
      }
      if (found.seo.redirect) return { ...base, status: 301, redirect: found.seo.redirect, head: '', body: '' }

      await found.preload()
      const body = renderToString(
        <StaticRouter location={url.pathname + url.search}>
          <Root app={app} origin={origin} data={data} />
        </StaticRouter>,
      )
      return { ...base, status: found.seo.status ?? 200, head: headToHtml(headOf(app.site, found.seo, url, origin)), body }
    },

    /** Yalnızca veri: tarayıcı sayfa geçişlerinde bunu ister (/__seyo/data). Sayfa çizilmez */
    async data(path: string, origin: string, context: RenderContext = {}): Promise<{ data: PageData; cacheable: boolean }> {
      const url = new URL(path, origin)
      const data = await resolve(app, url, origin).load(context.headers)
      const { seo } = resolve(app, url, origin, data)
      return { data, cacheable: (seo.cache ?? !seo.noindex) && !seo.redirect && (seo.status ?? 200) === 200 }
    },

    /**
     * sitemap.xml. Adres sayısı `sitemapSize`'ı aşarsa /sitemap.xml bir dizin olur ve parçalar
     * /sitemap-1.xml, /sitemap-2.xml… adreslerinden verilir (`part`). Olmayan parça için undefined döner.
     * changefreq ve priority yazılmaz: Google ikisini de yok sayar; önemli olan doğru lastmod'dur.
     */
    async sitemap(origin: string, part?: number) {
      const entries = await app.sitemap()
      const size = Math.min(app.sitemapSize ?? 25000, 50000)
      const count = Math.ceil(entries.length / size)
      const header = '<?xml version="1.0" encoding="UTF-8"?>\n'
      const urlset = (list: typeof entries) => {
        const withImages = list.some((e) => e.images?.length)
        const urls = list.map(({ path, lastmod, images }) =>
          [
            '  <url>',
            `    <loc>${escapeHtml(origin + path)}</loc>`,
            lastmod && `    <lastmod>${escapeHtml(lastmod)}</lastmod>`,
            ...(images ?? []).slice(0, 1000).map((src) => `    <image:image><image:loc>${escapeHtml(/^https?:/.test(src) ? src : origin + src)}</image:loc></image:image>`),
            '  </url>',
          ]
            .filter(Boolean)
            .join('\n'),
        )
        const ns = withImages ? ' xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"' : ''
        return `${header}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${ns}>\n${urls.join('\n')}\n</urlset>\n`
      }

      if (part !== undefined) {
        if (count <= 1 || !Number.isInteger(part) || part < 1 || part > count) return undefined
        return urlset(entries.slice((part - 1) * size, part * size))
      }
      if (count <= 1) return urlset(entries)

      const parts = Array.from({ length: count }, (_, i) => {
        // Parçanın tarihi, içindeki en yeni sayfanın tarihidir
        const latest = entries.slice(i * size, (i + 1) * size).reduce((max, e) => (e.lastmod && e.lastmod > max ? e.lastmod : max), '')
        return `  <sitemap>\n    <loc>${escapeHtml(`${origin}/sitemap-${i + 1}.xml`)}</loc>${latest ? `\n    <lastmod>${latest}</lastmod>` : ''}\n  </sitemap>`
      })
      return `${header}<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${parts.join('\n')}\n</sitemapindex>\n`
    },

    /** Tanımlı akış yolları */
    feeds: Object.keys(app.feeds ?? {}),

    async feed(path: string, origin: string) {
      return app.feeds?.[path]?.((p) => origin + p)
    },

    robots(origin: string) {
      return ['User-agent: *', 'Allow: /', ...app.disallow.map((p) => `Disallow: ${p}`), '', `Sitemap: ${origin}/sitemap.xml`, ''].join('\n')
    },
  }
}
