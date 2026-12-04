// SeyoJs SEO denetçisi: sitenin bütün sayfalarını sunucudaki hâliyle çizer ve
// arama motorlarının gördüğü HTML'i Google'ın yayımladığı kurallara göre denetler.
// Kaynaklar (Google Search Central):
//   Başlık bağlantıları      developers.google.com/search/docs/appearance/title-link
//   Açıklamalar              developers.google.com/search/docs/appearance/snippet
//   Canonical                developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls
//   noindex                  developers.google.com/search/docs/crawling-indexing/block-indexing
//   Bağlantılar              developers.google.com/search/docs/crawling-indexing/links-crawlable
//   Görseller                developers.google.com/search/docs/appearance/google-images
//   Ürün verisi              developers.google.com/search/docs/appearance/structured-data/merchant-listing

const decode = (s) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')

const attrsOf = (tag) => {
  const out = {}
  for (const m of tag.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) out[m[1].toLowerCase()] = decode(m[2] ?? '')
  return out
}
const tags = (html, name) => [...html.matchAll(new RegExp(`<${name}\\b([^>]*)>`, 'gi'))].map((m) => attrsOf(m[1]))
const textOf = (html) => decode(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()

/** Çizilmiş sayfadan denetimde kullanılacak bilgileri çıkarır */
export function parsePage({ head, body }) {
  const metas = tags(head, 'meta')
  const meta = (key) => metas.find((m) => m.name === key || m.property === key)?.content
  const jsonLd = [...head.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => {
    try {
      return JSON.parse(m[1])
    } catch {
      return { '@invalid': true }
    }
  })
  return {
    title: decode(/<title>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? '').trim(),
    description: meta('description'),
    robots: meta('robots') ?? '',
    canonical: tags(head, 'link').find((l) => l.rel === 'canonical')?.href,
    ogImage: meta('og:image'),
    jsonLd,
    h1: [...body.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => textOf(m[1])),
    images: tags(body, 'img'),
    links: [...body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map((m) => {
      const attrs = attrsOf(m[1])
      const alt = tags(m[2], 'img')
        .map((i) => i.alt)
        .join(' ')
      return { href: attrs.href, text: (textOf(m[2]) || attrs['aria-label'] || attrs.title || alt).trim() }
    }),
  }
}

const TITLE_MAX = 60 // Google sınır koymaz; bundan uzun başlıklar sonuçlarda çoğunlukla kesilir
const DESCRIPTION_MIN = 50
const DESCRIPTION_MAX = 160

function auditJsonLd(data, report) {
  if (data['@invalid']) return report('error', 'jsonld-gecersiz', 'Yapılandırılmış veri geçerli JSON değil')
  const type = data['@type']

  if (type === 'Product') {
    const offer = data.offers
    if (!data.name) report('error', 'urun-ad', 'Ürün verisinde ad (name) yok')
    if (!data.image || (Array.isArray(data.image) && !data.image.length)) report('error', 'urun-gorsel', 'Ürün verisinde görsel (image) yok')
    if (!offer) return report('error', 'urun-teklif', 'Ürün verisinde fiyat bilgisi (offers) yok')
    if (offer.price === undefined || Number.isNaN(Number(offer.price)) || Number(offer.price) < 0) report('error', 'urun-fiyat', 'Ürün verisinde geçerli fiyat (offers.price) yok')
    if (!offer.priceCurrency) report('error', 'urun-para-birimi', 'Ürün verisinde para birimi (offers.priceCurrency) yok')
    if (!offer.availability) report('warn', 'urun-stok', 'Ürün verisinde stok durumu (offers.availability) yok')
    if (!data.description) report('warn', 'urun-aciklama', 'Ürün verisinde açıklama (description) yok')
    if (!offer.shippingDetails) report('warn', 'urun-kargo', 'Ürün verisinde kargo bilgisi (offers.shippingDetails) yok')
    if (!offer.hasMerchantReturnPolicy) report('warn', 'urun-iade', 'Ürün verisinde iade koşulu (offers.hasMerchantReturnPolicy) yok')
    const rating = data.aggregateRating
    if (rating && (rating.ratingValue === undefined || !(rating.reviewCount ?? rating.ratingCount))) {
      report('error', 'urun-puan', 'Puan verisinde ratingValue ile reviewCount/ratingCount birlikte olmalı')
    }
  }

  if (type === 'BreadcrumbList') {
    const items = data.itemListElement ?? []
    if (!items.length) report('error', 'yol-bos', 'Sayfa yolu (BreadcrumbList) boş')
    items.forEach((item, i) => {
      if (item.position !== i + 1 || !item.name || !item.item) report('error', 'yol-eksik', 'Sayfa yolu öğesinde position, name ya da item eksik')
    })
  }
}

/** Tek bir sayfayı denetler. `indexable`: sayfa 200 dönüyor ve noindex değil */
export function auditPage(page, { indexable }) {
  const findings = []
  const report = (level, rule, message) => findings.push({ level, rule, message })

  if (!indexable) return findings

  if (!page.title) report('error', 'baslik-yok', 'Sayfanın başlığı (<title>) yok')
  else if (page.title.length > TITLE_MAX) report('warn', 'baslik-uzun', `Başlık ${page.title.length} karakter; ${TITLE_MAX} karakterden uzunu sonuçlarda kesilebilir`)

  if (!page.description) report('error', 'aciklama-yok', 'Açıklama (meta description) yok')
  else if (page.description.length < DESCRIPTION_MIN) report('warn', 'aciklama-kisa', `Açıklama ${page.description.length} karakter; sayfayı anlatmak için kısa`)
  else if (page.description.length > DESCRIPTION_MAX) report('warn', 'aciklama-uzun', `Açıklama ${page.description.length} karakter; ${DESCRIPTION_MAX} karakterden uzunu kesilir`)

  if (!page.canonical) report('error', 'canonical-yok', 'Asıl adres (canonical) yok')
  else if (!/^https?:\/\//.test(page.canonical)) report('error', 'canonical-goreli', 'Asıl adres tam adres (https://…) olmalı')

  if (page.h1.length === 0) report('error', 'h1-yok', 'Sayfada ana başlık (h1) yok')
  else if (page.h1.length > 1) report('warn', 'h1-cok', `Sayfada ${page.h1.length} ana başlık (h1) var; bir tane olmalı`)

  const noAlt = page.images.filter((img) => !('alt' in img)).length
  if (noAlt) report('error', 'gorsel-alt', `${noAlt} görselde alt metin özniteliği yok`)
  const noSrc = page.images.filter((img) => !img.src).length
  if (noSrc) report('error', 'gorsel-src', `${noSrc} görselde src yok (yalnızca srcset tarayıcıların hepsinde çalışmaz)`)

  if (!page.ogImage) report('warn', 'paylasim-gorseli', 'Paylaşım görseli (og:image) yok')

  const emptyLinks = page.links.filter((l) => l.href && !l.text).length
  if (emptyLinks) report('warn', 'baglanti-metni', `${emptyLinks} bağlantının metni yok; Google bağlantı metnini sayfayı anlamak için kullanır`)

  for (const data of page.jsonLd) auditJsonLd(data, report)
  return findings
}

const disallowed = (robots, path) =>
  robots
    .split('\n')
    .map((l) => /^Disallow:\s*(\S+)/i.exec(l)?.[1])
    .some((rule) => rule && path.startsWith(rule))

/**
 * Siteyi gezer ve bütün bulguları döndürür.
 * @param {{ render: Function, sitemap: Function, robots: Function }} app  Sunucu girişi (createRenderer çıktısı)
 */
export async function auditSite(app, { origin, limit = 5000 }) {
  const findings = []
  const report = (level, rule, message, path) => findings.push({ level, rule, message, path })

  const robots = app.robots(origin)
  // Sitemap bir dizinse parçaları tek tek okunur
  const rootSitemap = await app.sitemap(origin)
  const sitemapXml = rootSitemap.includes('<sitemapindex')
    ? (await Promise.all([...rootSitemap.matchAll(/<loc>[^<]*\/sitemap-(\d+)\.xml<\/loc>/g)].map((m) => app.sitemap(origin, Number(m[1]))))).map((xml) => xml ?? '').join('')
    : rootSitemap
  const inSitemap = new Set([...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => decode(m[1]).replace(origin, '') || '/'))
  const today = new Date().toISOString().slice(0, 10)
  const badDates = new Set([...sitemapXml.matchAll(/<lastmod>([^<]*)<\/lastmod>/g)].map((m) => m[1]).filter((d) => !/^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2}))?$/.test(d) || d.slice(0, 10) > today))

  // Sitemap'teki sayfalardan başlayıp iç bağlantıları izleyerek gez
  const pages = new Map()
  const linkedFrom = new Map()
  const queue = ['/', ...inSitemap]
  while (queue.length && pages.size < limit) {
    const path = queue.shift()
    if (pages.has(path)) continue
    const rendered = await app.render(path, origin)
    if (rendered.redirect) {
      pages.set(path, { status: rendered.status, redirect: rendered.redirect })
      continue
    }
    const page = parsePage(rendered)
    pages.set(path, { status: rendered.status, page })
    for (const { href } of page.links) {
      if (!href || !href.startsWith('/') || href.startsWith('//')) continue
      const target = href.split('#')[0] || '/'
      if (!linkedFrom.has(target)) linkedFrom.set(target, path)
      if (!pages.has(target)) queue.push(target)
    }
  }

  const isIndexable = (entry) => entry?.status === 200 && !/noindex/i.test(entry.page.robots)

  for (const [path, entry] of pages) {
    const from = linkedFrom.get(path)
    if (entry.redirect) {
      if (from) report('warn', 'baglanti-yonlenen', `Yönlenen adrese bağlantı var (${from} sayfasında); doğrudan ${entry.redirect} adresine bağlanmalı`, path)
      continue
    }
    if ((entry.status === 404 || entry.status === 410) && from) report('error', 'baglanti-kirik', `${entry.status === 410 ? 'Kaldırılmış sayfaya' : 'Kırık'} bağlantı (${from} sayfasında)`, path)
    if (entry.status >= 500) report('error', 'sunucu-hatasi', `Sayfa ${entry.status} döndü`, path)

    const indexable = isIndexable(entry)
    for (const f of auditPage(entry.page, { indexable })) report(f.level, f.rule, f.message, path)

    // noindex etiketi ancak sayfa taranabiliyorsa görülür
    if (entry.status === 200 && /noindex/i.test(entry.page.robots) && disallowed(robots, path)) {
      report('error', 'noindex-engelli', 'Sayfa noindex ama robots.txt taramayı engelliyor; Google etiketi göremez ve adresi yine de dizine ekleyebilir', path)
    }
    if (indexable && disallowed(robots, path)) report('error', 'robots-engelli', 'Dizine girmesi istenen sayfayı robots.txt engelliyor', path)

    if (indexable && entry.page.canonical) {
      const target = entry.page.canonical.replace(origin, '') || '/'
      const self = path.split('?')[0]
      if (target !== self) {
        const other = pages.get(target)
        if (other && !isIndexable(other)) report('error', 'canonical-hedef', `Asıl adres dizine girmeyen bir sayfayı gösteriyor: ${target}`, path)
      } else if (!path.includes('?') && !inSitemap.has(path)) {
        report('warn', 'sitemap-eksik', 'Dizine giren sayfa sitemap.xml içinde yok', path)
      }
    }
  }

  for (const path of inSitemap) {
    const entry = pages.get(path)
    if (!entry) continue
    if (entry.redirect) report('error', 'sitemap-yonlenen', `Sitemap'teki adres yönleniyor: ${entry.redirect}`, path)
    else if (entry.status !== 200) report('error', 'sitemap-durum', `Sitemap'teki adres ${entry.status} dönüyor`, path)
    else if (!isIndexable(entry)) report('error', 'sitemap-noindex', "Sitemap'teki sayfa noindex", path)
    else if ((entry.page.canonical?.replace(origin, '') || '/') !== path) report('error', 'sitemap-canonical', "Sitemap'teki adres sayfanın asıl adresiyle aynı değil", path)
    if (path !== '/' && !linkedFrom.has(path)) report('warn', 'yetim-sayfa', "Sayfa sitemap'te var ama hiçbir sayfadan bağlantı almıyor", path)
  }

  // Aynı başlık ya da açıklama birden çok sayfada: Google hangisini göstereceğini ayırt edemez
  const duplicates = (field, rule, label) => {
    const groups = new Map()
    for (const [path, entry] of pages) {
      if (!isIndexable(entry) || path.includes('?') || !entry.page[field]) continue
      groups.set(entry.page[field], [...(groups.get(entry.page[field]) ?? []), path])
    }
    for (const [value, paths] of groups) {
      if (paths.length > 1) report('error', rule, `${paths.length} sayfada aynı ${label}: “${value.slice(0, 60)}” (${paths.slice(1, 4).join(', ')})`, paths[0])
    }
  }
  duplicates('title', 'baslik-tekrar', 'başlık')
  duplicates('description', 'aciklama-tekrar', 'açıklama')

  // Ürün akışları: Google Merchant'ın zorunlu tuttuğu alanlar ve bağlantıların dizine giren sayfalara gitmesi
  let feedItems = 0
  for (const feedPath of app.feeds ?? []) {
    const xml = (await app.feed(feedPath, origin)) ?? ''
    for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      feedItems++
      const get = (name) => decode(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(item)?.[1] ?? '')
      const id = get('g:id') || '?'
      const where = `${feedPath} → ürün ${id}`
      for (const field of ['g:id', 'title', 'description', 'link', 'g:image_link', 'g:availability', 'g:price', 'g:condition']) {
        if (!get(field)) report('error', 'akis-eksik-alan', `Ürün akışında zorunlu alan yok: ${field}`, where)
      }
      if (get('g:price') && !/^\d+\.\d{2} [A-Z]{3}$/.test(get('g:price'))) report('error', 'akis-fiyat', `Fiyat biçimi "46000.00 TRY" gibi olmalı: ${get('g:price')}`, where)
      if (get('g:sale_price') && parseFloat(get('g:sale_price')) >= parseFloat(get('g:price'))) report('error', 'akis-indirim', 'İndirimli fiyat, fiyattan düşük olmalı', where)
      if (!get('g:brand') && get('g:identifier_exists') !== 'no') report('warn', 'akis-kimlik', 'Marka yoksa identifier_exists "no" olmalı', where)
      const target = pages.get(get('link').replace(origin, '') || '/')
      if (!isIndexable(target)) report('error', 'akis-baglanti', 'Akıştaki ürünün sayfası dizine girmiyor ya da bulunamıyor', where)
    }
  }

  for (const date of badDates) report('error', 'sitemap-tarih', `Sitemap'te geçersiz ya da gelecekte bir lastmod: ${date}`, '/sitemap.xml')

  // Olmayan adres 200 dönerse Google bunu "soft 404" sayar
  const missing = await app.render('/seyo-olmayan-sayfa-denetimi', origin)
  if (missing.status !== 404) report('error', 'soft-404', `Olmayan adres ${missing.status} döndü; 404 dönmeli`, '/seyo-olmayan-sayfa-denetimi')

  return { findings, pages: pages.size, indexable: [...pages.values()].filter(isIndexable).length, sitemap: inSitemap.size, feedItems }
}

/** Bulguları kurala göre gruplayıp okunur bir rapor yazar; hata sayısını döndürür */
export function printReport({ findings, pages, indexable, sitemap, feedItems }, { siteUrl }) {
  const groups = new Map()
  for (const f of findings) groups.set(f.rule, [...(groups.get(f.rule) ?? []), f])
  const errors = findings.filter((f) => f.level === 'error').length
  const warnings = findings.length - errors

  console.log(`\nSeyoJs SEO denetimi — ${pages} sayfa gezildi (${indexable} dizine giriyor, sitemap'te ${sitemap} adres${feedItems ? `, ürün akışında ${feedItems} ürün` : ''})\n`)
  if (!siteUrl) console.log("  !  Yayın adresi tanımlı değil (seyo.config.js → siteUrl). Canonical ve sitemap adresleri yerel adresle yazılıyor.\n")

  const sorted = [...groups.entries()].sort((a, b) => (a[1][0].level === b[1][0].level ? b[1].length - a[1].length : a[1][0].level === 'error' ? -1 : 1))
  for (const [rule, list] of sorted) {
    console.log(`  ${list[0].level === 'error' ? 'HATA ' : 'UYARI'}  ${rule}  (${list.length})`)
    for (const f of list.slice(0, 5)) console.log(`         ${f.path}\n           ${f.message}`)
    if (list.length > 5) console.log(`         … ve ${list.length - 5} sayfa daha`)
    console.log()
  }
  console.log(errors || warnings ? `${errors} hata, ${warnings} uyarı` : 'Sorun bulunmadı')
  return errors
}
