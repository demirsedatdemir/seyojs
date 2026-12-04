import { describe, expect, it } from 'vitest'
import { auditPage, auditSite, parsePage } from '../lib/check.js'

const origin = 'https://site.com'
const head = ({ title = 'Osmanlı Gümüş Cep Saati — Site', description = 'Osmanlı dönemi, çok iyi kondisyonda gümüş cep saati; mekanizması çalışıyor.', path = '/a', extra = '' } = {}) =>
  `<title>${title}</title><meta name="description" content="${description}"><link rel="canonical" href="${origin}${path}"><meta property="og:image" content="${origin}/a.webp">${extra}`
const rules = (findings) => findings.map((f) => f.rule)

describe('parsePage', () => {
  it('başlığı, etiketleri, bağlantıları ve görselleri çıkarır', () => {
    const page = parsePage({
      head: head({ title: 'A &amp; B' }) + '<script type="application/ld+json">{"@type":"Product","name":"x"}</script>',
      body: '<h1>Başlık <b>iki</b></h1><a href="/b"><img src="/i.webp" alt="Saat"></a><a href="/c" aria-label="Sepet"></a>',
    })
    expect(page.title).toBe('A & B')
    expect(page.canonical).toBe('https://site.com/a')
    expect(page.h1).toEqual(['Başlık iki'])
    expect(page.links).toEqual([{ href: '/b', text: 'Saat' }, { href: '/c', text: 'Sepet' }])
    expect(page.jsonLd[0].name).toBe('x')
  })

  it('bozuk yapılandırılmış veriyi işaretler', () => {
    const page = parsePage({ head: '<script type="application/ld+json">{bozuk</script>', body: '' })
    expect(rules(auditPage({ ...page, title: 't', description: 'd'.repeat(60), canonical: origin, h1: ['x'], ogImage: 'x' }, { indexable: true }))).toContain('jsonld-gecersiz')
  })
})

describe('auditPage', () => {
  const ok = { head: head(), body: '<h1>Saat</h1><img src="/i.webp" alt="Saat"><a href="/b">Diğer</a>' }

  it('kurallara uyan sayfada bulgu yoktur', () => {
    expect(auditPage(parsePage(ok), { indexable: true })).toEqual([])
  })

  it('dizine girmeyen sayfayı denetlemez', () => {
    expect(auditPage(parsePage({ head: '', body: '' }), { indexable: false })).toEqual([])
  })

  it('eksik başlık, açıklama, canonical, h1 ve alt metni yakalar', () => {
    const found = rules(auditPage(parsePage({ head: '', body: '<img src="/i.webp"><a href="/b"></a>' }), { indexable: true }))
    expect(found).toEqual(expect.arrayContaining(['baslik-yok', 'aciklama-yok', 'canonical-yok', 'h1-yok', 'gorsel-alt', 'baglanti-metni', 'paylasim-gorseli']))
  })

  it('ürün verisinde Google’ın zorunlu tuttuğu alanları ister', () => {
    const product = (data) => parsePage({ head: head({ extra: `<script type="application/ld+json">${JSON.stringify({ '@type': 'Product', ...data })}</script>` }), body: ok.body })
    expect(rules(auditPage(product({ name: 'Saat' }), { indexable: true }))).toEqual(expect.arrayContaining(['urun-gorsel', 'urun-teklif']))
    expect(rules(auditPage(product({ name: 'Saat', image: ['/a.webp'], offers: { price: 10 } }), { indexable: true }))).toContain('urun-para-birimi')
    const full = { name: 'Saat', description: 'x', image: ['/a.webp'], offers: { price: 10, priceCurrency: 'TRY', availability: 'InStock', shippingDetails: {}, hasMerchantReturnPolicy: {} } }
    expect(auditPage(product(full), { indexable: true })).toEqual([])
  })
})

describe('auditSite', () => {
  /** Sahte site: yol → sayfa */
  const site = (pages, { robots = '', sitemap = Object.keys(pages) } = {}) => ({
    robots: () => robots,
    sitemap: () => sitemap.map((p) => `<loc>${origin}${p}</loc>`).join(''),
    render: async (path) => pages[path] ?? { status: 404, head: '<meta name="robots" content="noindex">', body: '' },
  })
  const page = (path, title, links = [], extra = {}) => ({
    status: 200,
    head: head({ title, path, description: `${title} sayfasının yeterince uzun ve kendine özgü açıklaması burada.` }),
    body: `<h1>${title}</h1>` + links.map((l) => `<a href="${l}">git</a>`).join(''),
    ...extra,
  })

  it('kırık bağlantıyı, tekrar eden başlığı ve yetim sayfayı bulur', async () => {
    const { findings } = await auditSite(site({ '/': page('/', 'Ana', ['/a', '/yok']), '/a': page('/a', 'Aynı'), '/b': page('/b', 'Aynı') }), { origin })
    const found = rules(findings)
    expect(found).toContain('baglanti-kirik')
    expect(found).toContain('baslik-tekrar')
    expect(findings.find((f) => f.rule === 'yetim-sayfa')?.path).toBe('/b')
  })

  it('noindex sayfanın robots.txt ile engellenmesini hata sayar', async () => {
    const hidden = { status: 200, head: '<meta name="robots" content="noindex, follow">', body: '' }
    const { findings } = await auditSite(site({ '/': page('/', 'Ana', ['/sepet']), '/sepet': hidden }, { robots: 'Disallow: /sepet', sitemap: ['/'] }), { origin })
    expect(rules(findings)).toContain('noindex-engelli')
  })

  it('sitemap’te yönlenen ya da noindex sayfayı ve soft 404’ü yakalar', async () => {
    const app = site({ '/': page('/', 'Ana', ['/eski', '/gizli']), '/eski': { status: 301, redirect: '/' }, '/gizli': { status: 200, head: '<meta name="robots" content="noindex">', body: '' } })
    const always200 = { ...app, render: async (path) => (await app.render(path)).status === 404 ? page(path, 'Bulunamadı') : app.render(path) }
    const found = rules((await auditSite(always200, { origin })).findings)
    expect(found).toEqual(expect.arrayContaining(['sitemap-yonlenen', 'sitemap-noindex', 'soft-404']))
  })
})
